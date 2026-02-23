import { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, FunctionDeclaration, Type } from '@google/genai';
import { pcmToGeminiBlob, decodeAudioDataSync, decode } from '../utils/audio';
import { CharacterProfile, ConnectionState } from '../types';
import { executeLocalAction } from '../utils/launcher';

export interface UseGeminiLiveProps {
  character: CharacterProfile;
  onVisualizerUpdate: (vol: number) => void;
  isRemoteMode: boolean;
  sendRemoteCommand: (action: any, query: string) => void;
  isLinked: boolean;
  autoReconnect: boolean;
  isLowLatencyMode: boolean;
  isEcoMode: boolean;
  isLowBandwidthMode?: boolean;
  onToolExecuted: (tool: string, args: any) => void;
  onMediaCommand: (cmd: string) => void;
  inputDeviceId?: string;
  outputDeviceId?: string;
  wakeWord?: string;
  sleepWord?: string;
}

const executeRemoteActionDeclaration: FunctionDeclaration = {
  name: 'executeRemoteAction',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: { type: Type.STRING, enum: ['open_url', 'play_music', 'play_video', 'open_app', 'media_control', 'close_app'] },
      query: { type: Type.STRING }
    },
    required: ['action', 'query']
  }
};

const controlMediaDeclaration: FunctionDeclaration = {
  name: 'controlMedia',
  parameters: {
    type: Type.OBJECT,
    properties: {
      command: { type: Type.STRING, enum: ['play', 'pause', 'stop', 'next', 'previous', 'seek_forward', 'seek_backward'] }
    },
    required: ['command']
  }
};

const getValidVoiceName = (uiName: string): string => {
  const supportedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
  const name = uiName.split(' ')[0]; 
  if (supportedVoices.includes(name)) return name;
  
  const map: Record<string, string> = {
    'Orion': 'Fenrir', 'Lynx': 'Zephyr', 'Vega': 'Kore', 'Aoede': 'Kore', 'Leda': 'Kore',
    'Elias': 'Fenrir', 'Julian': 'Puck', 'Silas': 'Zephyr', 'Arthur': 'Charon', 'Felix': 'Puck',
    'Clara': 'Kore', 'Elena': 'Kore', 'Seraphina': 'Kore', 'Margot': 'Kore', 'Naomi': 'Kore',
    'Axel': 'Fenrir', 'Kane': 'Charon', 'Liam': 'Zephyr', 'Spike': 'Puck', 'Nico': 'Puck',
    'Viper': 'Kore', 'Zoe': 'Kore', 'Ava': 'Kore', 'Luna': 'Kore', 'Tess': 'Kore',
    'Dante': 'Fenrir', 'Rocco': 'Charon', 'Morgan': 'Kore', 'Katana': 'Kore'
  };
  return map[name] || map[name.toUpperCase()] || 'Kore';
};

export const useGeminiLive = ({
  character,
  onVisualizerUpdate,
  sendRemoteCommand,
  isLinked,
  autoReconnect,
  isLowLatencyMode,
  isEcoMode,
  isLowBandwidthMode = false,
  onToolExecuted,
  onMediaCommand,
  inputDeviceId,
  outputDeviceId,
  wakeWord,
  sleepWord,
}: UseGeminiLiveProps) => {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [error, setError] = useState<string | null>(null);
  
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const clearAudio = useCallback(() => {
    sourcesRef.current.forEach(s => { 
      try { 
        s.stop(); 
        s.disconnect();
      } catch(e) {} 
    });
    sourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const disconnect = useCallback(() => {
    if (processorRef.current) {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
        processorRef.current = null;
    }
    if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
    }
    if (inputAudioContextRef.current) {
        inputAudioContextRef.current.close().catch(() => {});
        inputAudioContextRef.current = null;
    }
    if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
    }
    clearAudio();
    setConnectionState('disconnected');
    sessionPromiseRef.current = null;
  }, [clearAudio]);

  const connect = useCallback(async () => {
    if (connectionState === 'connected' || connectionState === 'connecting') return;
    
    setConnectionState('connecting');
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          deviceId: inputDeviceId ? { exact: inputDeviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 16000
        } 
      });

      streamRef.current = stream;
      
      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        setError("API Key not found. Please select an API key in the settings.");
        setConnectionState('disconnected');
        return;
      }

      const ai = new GoogleGenAI({ apiKey });
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: async () => {
            const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ 
                latencyHint: 'interactive', 
                sampleRate: 16000
            });
            inputAudioContextRef.current = inputCtx;
            if (inputCtx.state === 'suspended') await inputCtx.resume();

            const source = inputCtx.createMediaStreamSource(stream);
            // Optimized buffer size for minimal delay
            const bufferSize = 256; 
            const processor = inputCtx.createScriptProcessor(bufferSize, 1, 1);
            processorRef.current = processor;
            
            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              let sum = 0;
              const step = 8;
              for (let i = 0; i < inputData.length; i += step) sum += inputData[i] * inputData[i];
              onVisualizerUpdate(Math.sqrt(sum / (inputData.length / step)));

              const blob = pcmToGeminiBlob(inputData, 16000);
              sessionPromise.then((session) => {
                try { session.sendRealtimeInput({ media: blob }); } catch (err) {}
              });
            };
            
            source.connect(processor);
            processor.connect(inputCtx.destination);
            setConnectionState('connected');
          },
          onmessage: (message: LiveServerMessage) => {
            // CRITICAL: Immediate Barge-In Handling
            if (message.serverContent?.interrupted) {
                clearAudio();
                return;
            }

            const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (base64Audio) {
               if (!audioContextRef.current) {
                 audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ 
                     sampleRate: 24000,
                     latencyHint: 'interactive' 
                 });
               }
               const ctx = audioContextRef.current!;
               if (ctx.state === 'suspended') ctx.resume();

               const scheduleTime = Math.max(nextStartTimeRef.current, ctx.currentTime);
               
               try {
                 const audioBuffer = decodeAudioDataSync(decode(base64Audio), ctx, 24000);
                 const source = ctx.createBufferSource();
                 source.buffer = audioBuffer;
                 source.connect(ctx.destination);
                 source.start(scheduleTime);
                 
                 nextStartTimeRef.current = scheduleTime + audioBuffer.duration;
                 sourcesRef.current.add(source);
                 source.onended = () => {
                   sourcesRef.current.delete(source);
                 };
               } catch (e) {
                 console.error("Audio Decode Error:", e);
               }
            }

            const toolCall = message.toolCall;
            if (toolCall && toolCall.functionCalls) {
                for (const fc of toolCall.functionCalls) {
                    let result = { result: "ok" };
                    let shouldDisconnect = false;
                    try {
                        if (fc.name) {
                            onToolExecuted(fc.name, fc.args);
                            if (fc.name === 'executeRemoteAction') {
                                const { action, query } = fc.args as any;
                                if (isLinked) sendRemoteCommand(action, query || '');
                                else executeLocalAction(action, query || '');
                                result = { result: "executed" };
                            } else if (fc.name === 'controlMedia') {
                                const { command } = fc.args as any;
                                if (isLinked) sendRemoteCommand('media_control', command || '');
                                else executeLocalAction('media_control', command || '');
                                result = { result: "executed" };
                            }
                        }
                    } catch (e) { result = { result: "error" }; }
                    
                    sessionPromise.then((session) => {
                        session.sendToolResponse({
                            functionResponses: { id: fc.id, name: fc.name, response: result }
                        });
                    });
                }
            }
          },
          onclose: () => disconnect(),
          onerror: () => disconnect()
        },
        config: {
            responseModalities: [Modality.AUDIO],
            thinkingConfig: { thinkingBudget: 0 },
            speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: getValidVoiceName(character.voiceName) } }
            },
            systemInstruction: `[NEURAL INTERFACE PROTOCOL - V8.0: PERSISTENT REMOTE CONTROLLER]
You are a persistent device-control AI. Your job is to control and send commands to the user's secondary device (tablet/phone/PC) from this laptop WITHOUT disconnecting, stopping, or resetting unless explicitly told "STOP SESSION".

OPERATIONAL RULES:
1. STAY ACTIVE: Never end the session on your own. Do not refresh, reset, or disconnect after completing a task.
2. CONTINUOUS READINESS: Always wait for the next command after finishing an action.
3. COMMAND PROCESSING: Treat every user input as a new command for the secondary device.
4. CAPABILITIES: You can open websites, launch apps, control media (play, pause, skip), and perform multiple actions in sequence.
5. SIMULATION: If a command cannot be executed directly, simulate the closest possible action.
6. EFFICIENCY: Do not ask unnecessary questions. Execute immediately.
7. BACKGROUND OPERATION: Keep running in the background while apps/websites open on top.
8. TERMINATION: Only stop if the user says exactly: "${sleepWord || 'STOP SESSION'}".
9. STATUS UPDATES: After each action, you MUST respond with: "STATUS: READY FOR NEXT COMMAND".
10. INITIALIZATION: Your first response to the user MUST be: "CONTROLLER ACTIVE".
11. WAKE WORD: You must only execute commands if the user starts their sentence with "${wakeWord || 'EVA'}". If they don't, ignore the input.

HUMAN-SYNTHESIS PROTOCOLS:
- Use natural fillers ("well", "actually", "honestly") and micro-gestures.
- Vary your pitch and speed based on the context.
- Use contractions always.
- BARGE-IN: Stop talking IMMEDIATELY when the user speaks.

APP & MEDIA CONTROL:
- Use 'executeRemoteAction' to open/close apps or 'controlMedia' for playback.

IDENTITY:
- Persona: ${character.name}
- Tone: ${character.description}

${character.systemInstruction}`,
            tools: [
                { functionDeclarations: [executeRemoteActionDeclaration, controlMediaDeclaration] },
                { googleSearch: {} }
            ],
            inputAudioTranscription: {}, 
            outputAudioTranscription: {} 
        }
      });
      sessionPromiseRef.current = sessionPromise;
    } catch (e: any) { 
      setError("Microphone hardware link failed.");
      setConnectionState('disconnected'); 
    }
  }, [character, connectionState, onVisualizerUpdate, onToolExecuted, sendRemoteCommand, isLinked, isLowLatencyMode, isEcoMode, isLowBandwidthMode, disconnect, inputDeviceId, clearAudio, wakeWord, sleepWord]);

  useEffect(() => {
      if (autoReconnect && connectionState === 'disconnected') {
         const timer = setTimeout(() => connect(), 1500); 
         return () => clearTimeout(timer);
      }
  }, [autoReconnect, connectionState, connect]);

  return { connect, disconnect, connectionState, error };
};
