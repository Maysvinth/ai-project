import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, Settings, Activity, Zap, Wifi, Volume2, Power, ArrowRight, Moon, Globe, Music, Youtube, AppWindow, PlayCircle, CheckCircle, ChevronLeft, ChevronRight, Plus, X, Users, Wind, Tablet, Headphones, Speaker, Leaf, Palette, Save, Trash2, Link, Laptop, Link2Off, Monitor, Command, ZapOff, WifiOff, ShieldCheck, ShieldAlert, Cpu, Sparkles, AlertCircle, Key } from 'lucide-react';
import AvatarVisualizer from './components/AvatarVisualizer';
import DraggableStatusWidget from './components/DraggableStatusWidget';
import { useGeminiLive } from './hooks/useGeminiLive';
import { useDevicePairing } from './hooks/useDevicePairing';
import { CHARACTERS, VOICE_LIBRARY } from './constants';
import { CharacterProfile, VoiceName, LinkPermissions } from './types';
import { executeLocalAction } from './utils/launcher';
import { playSystemSound } from './utils/audio';

// Extend window for AI Studio API
declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

const App: React.FC = () => {
  const [hasSelectedKey, setHasSelectedKey] = useState<boolean>(true);

  useEffect(() => {
    const checkKey = async () => {
      if (window.aistudio) {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setHasSelectedKey(hasKey);
      }
    };
    checkKey();
  }, []);

  const handleOpenKeySelector = async () => {
    if (window.aistudio) {
      await window.aistudio.openSelectKey();
      setHasSelectedKey(true);
    }
  };

  const [customCharacters, setCustomCharacters] = useState<CharacterProfile[]>(() => {
    try {
      const saved = localStorage.getItem('eva_custom_characters');
      return saved ? JSON.parse(saved) : [];
    } catch (e) { return []; }
  });

  const allCharacters = useMemo(() => [...CHARACTERS, ...customCharacters], [customCharacters]);

  const [activeCharacter, setActiveCharacter] = useState<CharacterProfile>(() => {
    const savedId = localStorage.getItem('eva_active_character_id');
    const found = allCharacters.find(c => c.id === savedId) || allCharacters[0];
    return found;
  });

  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'personalities' | 'link' | 'display'>('general');
  
  const [isVoiceDetected, setIsVoiceDetected] = useState(false);
  const voiceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [alwaysOn, setAlwaysOn] = useState(() => localStorage.getItem('eva_always_on') === 'true');
  const [wakeWord, setWakeWord] = useState(() => localStorage.getItem('eva_wake_word') || 'EVA');
  const [sleepWord, setSleepWord] = useState(() => localStorage.getItem('eva_sleep_word') || 'STOP SESSION');
  const [isLowLatency, setIsLowLatency] = useState(() => localStorage.getItem('eva_low_latency') === 'true');
  const [isEcoMode, setIsEcoMode] = useState(() => localStorage.getItem('eva_eco_mode') === 'true');
  const [isLowBandwidth, setIsLowBandwidth] = useState(() => localStorage.getItem('eva_low_bandwidth') === 'true');
  const [showWidget, setShowWidget] = useState(() => localStorage.getItem('eva_show_widget') !== 'false');

  const [linkPermissions, setLinkPermissions] = useState<LinkPermissions>(() => {
    try {
      const saved = localStorage.getItem('eva_link_permissions');
      return saved ? JSON.parse(saved) : { allowUrl: true, allowMedia: true, allowApps: false };
    } catch (e) { return { allowUrl: true, allowMedia: true, allowApps: false }; }
  });

  const [inputDeviceId, setInputDeviceId] = useState(() => localStorage.getItem('eva_input_device_id') || '');
  const [outputDeviceId, setOutputDeviceId] = useState(() => localStorage.getItem('eva_output_device_id') || '');
  const [availableDevices, setAvailableDevices] = useState<MediaDeviceInfo[]>([]);

  const [remoteIdInput, setRemoteIdInput] = useState('');

  // Character Editor State
  const [showCharEditor, setShowCharEditor] = useState(false);
  const [newChar, setNewChar] = useState<Partial<CharacterProfile>>({
    name: '',
    voiceName: 'Zephyr',
    themeColor: 'cyan',
    visualizerColor: '#06b6d4',
    systemInstruction: '',
    description: ''
  });

  const fetchDevices = useCallback(async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {});
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAvailableDevices(devices);
    } catch (e) { console.error(e); }
  }, []);

  useEffect(() => {
    fetchDevices();
    navigator.mediaDevices.addEventListener('devicechange', fetchDevices);
    return () => navigator.mediaDevices.removeEventListener('devicechange', fetchDevices);
  }, [fetchDevices]);

  const [feedback, setFeedback] = useState<{ message: string, icon: React.ReactNode, type: 'success' | 'info' | 'error' } | null>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback((message: string, icon: React.ReactNode = <Activity className="w-4 h-4"/>, type: 'success' | 'info' | 'error' = 'info') => {
    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    setFeedback({ message, icon, type });
    playSystemSound(type === 'success' ? 'notification' : (type === 'error' ? 'error' : 'ui_click'));
    feedbackTimeoutRef.current = setTimeout(() => setFeedback(null), 3000);
  }, []);

  const { role, pairingCode, connectionStatus, initializeHost, connectToHost, sendCommand, disconnectP2P } = useDevicePairing({
    onCommandReceived: (action, query) => {
      let allowed = false;
      if (action === 'open_url') allowed = linkPermissions.allowUrl;
      else if (['play_music', 'play_video', 'media_control'].includes(action)) allowed = linkPermissions.allowMedia;
      else if (['open_app', 'close_app'].includes(action)) allowed = linkPermissions.allowApps;

      if (allowed) {
        showFeedback(`Remote Exec: ${action}`, <Zap className="w-4 h-4 text-amber-400"/>, 'success');
        executeLocalAction(action, query);
      } else {
        showFeedback(`Blocked: ${action}`, <ShieldAlert className="w-4 h-4 text-red-400"/>, 'error');
      }
    }
  });

  const volumeRef = useRef<number>(0);

  const handleToolExecution = useCallback((toolName: string, args: any) => {
    const action = toolName === 'executeRemoteAction' ? args.action : 'media_control';
    showFeedback(`Forwarding: ${action}`, <ArrowRight className="w-4 h-4"/>, 'info');
  }, [showFeedback]);

  const { connect, disconnect, connectionState, error } = useGeminiLive({
    character: activeCharacter,
    onVisualizerUpdate: (vol) => {
      volumeRef.current = vol;
      if (vol > 0.02) {
        setIsVoiceDetected(true);
        if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
        voiceTimeoutRef.current = setTimeout(() => setIsVoiceDetected(false), 300);
      }
    },
    isRemoteMode: false,
    isLinked: connectionStatus === 'connected',
    sendRemoteCommand: (action, query) => sendCommand(action as any, query),
    autoReconnect: alwaysOn,
    isLowLatencyMode: isLowLatency,
    isEcoMode: isEcoMode || isLowBandwidth,
    isLowBandwidthMode: isLowBandwidth,
    onToolExecuted: handleToolExecution,
    onMediaCommand: () => {},
    inputDeviceId,
    outputDeviceId,
    wakeWord,
    sleepWord
  });

  useEffect(() => {
    localStorage.setItem('eva_active_character_id', activeCharacter.id);
  }, [activeCharacter]);

  useEffect(() => {
    localStorage.setItem('eva_always_on', alwaysOn.toString());
    localStorage.setItem('eva_wake_word', wakeWord);
    localStorage.setItem('eva_sleep_word', sleepWord);
    localStorage.setItem('eva_low_latency', isLowLatency.toString());
    localStorage.setItem('eva_eco_mode', isEcoMode.toString());
    localStorage.setItem('eva_low_bandwidth', isLowBandwidth.toString());
    localStorage.setItem('eva_show_widget', showWidget.toString());
    localStorage.setItem('eva_link_permissions', JSON.stringify(linkPermissions));
    localStorage.setItem('eva_custom_characters', JSON.stringify(customCharacters));
  }, [alwaysOn, wakeWord, sleepWord, isLowLatency, isEcoMode, isLowBandwidth, showWidget, linkPermissions, customCharacters]);

  const handleMicToggle = () => {
    if (connectionState === 'connected' || connectionState === 'connecting') { 
      playSystemSound('power_off'); 
      disconnect(); 
    }
    else { 
      playSystemSound('power_on'); 
      connect(); 
    }
  };

  const cycleCharacter = (direction: 'next' | 'prev') => {
    const currentIndex = allCharacters.findIndex(c => c.id === activeCharacter.id);
    let nextIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex >= allCharacters.length) nextIndex = 0;
    if (nextIndex < 0) nextIndex = allCharacters.length - 1;
    setActiveCharacter(allCharacters[nextIndex]);
    showFeedback(`Neural Core: ${allCharacters[nextIndex].name}`, <Users className="w-4 h-4"/>);
  };

  const toggleLinkPermission = (key: keyof LinkPermissions) => {
    setLinkPermissions(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const saveCustomCharacter = () => {
    if (!newChar.name || !newChar.systemInstruction) {
      showFeedback('Missing Neural Parameters', <ShieldAlert className="w-4 h-4"/>, 'error');
      return;
    }
    const id = `custom_${Date.now()}`;
    const char = { ...newChar, id } as CharacterProfile;
    setCustomCharacters(prev => [...prev, char]);
    setActiveCharacter(char);
    setShowCharEditor(false);
    showFeedback(`Core Created: ${char.name}`, <Sparkles className="w-4 h-4"/>, 'success');
  };

  const deleteCharacter = (id: string) => {
    setCustomCharacters(prev => prev.filter(c => c.id !== id));
    if (activeCharacter.id === id) setActiveCharacter(CHARACTERS[0]);
    showFeedback('Core Purged', <Trash2 className="w-4 h-4"/>, 'info');
  };

  // Helper to determine status message
  const getStatusMessage = () => {
    if (error) return "Microphone hardware failure detected.";
    if (connectionState === 'connecting') return "Initializing Neural Link...";
    if (connectionState === 'connected') return "Active and ready.";
    return "Disconnected. Initialize to start.";
  };

  return (
    <div className="h-[100dvh] bg-[#050505] text-white flex flex-col font-sans overflow-hidden relative">
      <div className={`absolute inset-0 bg-gradient-to-br from-${activeCharacter.themeColor}-900/20 via-transparent to-black pointer-events-none transition-all duration-1000`} />
      
      {feedback && (
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          className="fixed top-20 left-1/2 -translate-x-1/2 z-[200] px-4 py-2 bg-black/80 border border-white/20 rounded-full flex items-center space-x-2 backdrop-blur-md"
        >
          <div className={`${feedback.type === 'success' ? 'text-green-400' : (feedback.type === 'error' ? 'text-red-400' : 'text-cyan-400')}`}>{feedback.icon}</div>
          <span className="text-xs font-mono uppercase tracking-widest">{feedback.message}</span>
        </motion.div>
      )}

      {!hasSelectedKey && (
        <div className="fixed top-0 left-0 w-full z-[300] bg-amber-500 text-black px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wider">Paid API Key Required for Live Interaction</span>
          </div>
          <button 
            onClick={handleOpenKeySelector}
            className="bg-black text-white px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-gray-900 transition-colors"
          >
            Select Key
          </button>
        </div>
      )}

      {showWidget && (
        <DraggableStatusWidget 
          isRunning={connectionState === 'connected'}
          isListening={isVoiceDetected}
          characterName={activeCharacter.name}
          onToggleConnection={handleMicToggle}
          onCycleVoice={(dir) => cycleCharacter(dir)}
          onPopOut={() => window.open(window.location.href, '_blank', 'width=300,height=400')}
          onClose={() => setShowWidget(false)}
          isLowBandwidth={isLowBandwidth}
        />
      )}

      <div className="fixed top-4 right-4 z-[100] flex items-center space-x-2">
        {connectionStatus === 'connected' && (
          <div className="px-3 py-1 bg-green-500/20 border border-green-500/50 rounded-full flex items-center space-x-2 animate-pulse">
            <Wifi className="w-3 h-3 text-green-400" />
            <span className="text-[10px] font-mono text-green-400 uppercase tracking-widest">Linked</span>
          </div>
        )}
        <button onClick={() => { setIsLowLatency(!isLowLatency); showFeedback(`Turbo: ${!isLowLatency ? 'ON' : 'OFF'}`, <Zap className="w-4 h-4"/>); }} className={`p-3 rounded-full bg-black/40 border transition-all duration-300 ${isLowLatency ? 'border-cyan-500 text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.3)]' : 'border-white/10 text-gray-400'} backdrop-blur-sm group hover:scale-105 active:scale-95`}>
          <Zap className={`w-5 h-5 ${isLowLatency ? 'animate-pulse' : 'group-hover:text-white'}`} />
        </button>
        <button onClick={() => setShowSettings(!showSettings)} className="p-3 bg-black/40 border border-white/10 rounded-full text-gray-400 hover:text-white backdrop-blur-sm transition-all hover:scale-105 active:scale-95 group">
          <Settings className="w-5 h-5 group-hover:rotate-45 transition-transform" />
        </button>
      </div>

      <main className="flex-1 flex flex-col relative z-10 overflow-hidden">
        {/* Neural Link Status Banner */}
        {connectionState === 'connected' && (
          <div className="absolute top-6 left-6 z-[100] animate-in slide-in-from-left-4 duration-500">
            <div className={`flex items-center space-x-3 px-4 py-2 rounded-2xl border backdrop-blur-xl transition-all duration-700 bg-green-900/10 border-green-500/30 text-green-400`}>
               <div className={`w-2 h-2 rounded-full bg-green-500 animate-pulse`} />
               <span className="text-[10px] font-display font-bold tracking-widest uppercase italic">Neural Uplink Active</span>
            </div>
          </div>
        )}

        {/* Hardware Error Feedback */}
        {error && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] w-full max-w-md px-6 animate-in zoom-in-95 duration-500">
             <div className="bg-red-900/20 border border-red-500/50 backdrop-blur-2xl p-6 rounded-3xl flex flex-col items-center text-center">
                <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
                <h2 className="text-xl font-display font-bold text-white mb-2 uppercase">Hardware Link Error</h2>
                <p className="text-sm text-gray-400 mb-6 italic">{error}</p>
                <button onClick={handleMicToggle} className="px-8 py-3 bg-red-600 hover:bg-red-500 text-white rounded-full text-xs font-bold uppercase tracking-widest transition-all">Re-establish Link</button>
             </div>
          </div>
        )}

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-[85vw] h-[85vw] max-w-[500px] max-h-[500px] sm:w-[50vh] sm:h-[50vh] relative flex items-center justify-center">
            <AvatarVisualizer 
              volumeRef={volumeRef} 
              color={activeCharacter.visualizerColor} 
              isActive={connectionState === 'connected'} 
              ecoMode={isEcoMode || isLowBandwidth} 
              turboMode={isLowLatency} 
            />
          </div>
        </div>
        
        <div className="w-full pb-12 pt-4 px-6 flex flex-col items-center">
          <div className="mb-8 relative group animate-fade-in">
            <div className={`absolute inset-0 bg-${activeCharacter.themeColor}-500/10 blur-xl rounded-full group-hover:bg-${activeCharacter.themeColor}-500/20 transition-all duration-700`} />
            <div className="flex items-center bg-black/40 border border-white/10 backdrop-blur-md rounded-full px-2 py-1.5 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/5 to-transparent pointer-events-none" />
              <button onClick={() => cycleCharacter('prev')} className={`p-3 rounded-full hover:bg-${activeCharacter.themeColor}-500/20 text-gray-400 hover:text-white transition-all active:scale-90`}><ChevronLeft className="w-6 h-6" /></button>
              <div className="px-8 min-w-[200px] text-center pointer-events-none select-none">
                <h1 className={`text-2xl sm:text-3xl font-display font-bold text-${activeCharacter.themeColor}-400 tracking-tighter drop-shadow-[0_0_10px_rgba(0,0,0,0.8)] uppercase`}>{activeCharacter.name}</h1>
                <div className="flex items-center justify-center space-x-2 mt-0.5">
                  <div className={`w-1.5 h-1.5 rounded-full transition-colors duration-500 ${connectionState === 'connected' ? 'bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.6)]' : 'bg-gray-600'}`} />
                  <p className={`font-mono text-[8px] uppercase tracking-[0.2em] transition-colors duration-300 text-gray-500`}>
                    {getStatusMessage().toUpperCase()}
                  </p>
                </div>
              </div>
              <button onClick={() => cycleCharacter('next')} className={`p-3 rounded-full hover:bg-${activeCharacter.themeColor}-500/20 text-gray-400 hover:text-white transition-all active:scale-90`}><ChevronRight className="w-6 h-6" /></button>
            </div>
          </div>
          <button onClick={handleMicToggle} className={`relative w-24 h-24 rounded-full border-2 flex items-center justify-center transition-all duration-300 transform hover:scale-110 active:scale-90 ${connectionState === 'connected' ? 'border-red-500/50 bg-red-900/10 text-red-400 shadow-[0_0_25px_rgba(239,68,68,0.2)]' : (connectionState === 'connecting' ? 'border-yellow-500/50 bg-yellow-900/10 text-yellow-400' : `border-${activeCharacter.themeColor}-500/50 bg-${activeCharacter.themeColor}-900/10 text-${activeCharacter.themeColor}-400 shadow-[0_0_25px_rgba(34,197,94,0.1)]`)}`}>
            {connectionState === 'connected' ? <MicOff className="w-10 h-10" /> : <Mic className={`w-10 h-10 ${connectionState === 'connecting' ? 'animate-pulse' : ''}`} />}
          </button>
        </div>
      </main>

      {showSettings && (
        <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0a0a0a] border border-gray-800 rounded-2xl max-w-5xl w-full h-[650px] flex shadow-2xl relative overflow-hidden flex-col md:flex-row">
            <div className="w-full md:w-64 bg-black/40 border-r border-gray-800 p-4 flex flex-col space-y-2">
               <h3 className="text-xl font-display font-bold text-white mb-6 flex items-center"><Settings className="w-5 h-5 mr-2 text-cyan-500" /> SYSTEM</h3>
               <button onClick={() => setSettingsTab('general')} className={`text-left px-4 py-3 rounded-lg flex items-center space-x-3 transition-colors ${settingsTab === 'general' ? 'bg-cyan-900/20 text-cyan-400 border border-cyan-900' : 'text-gray-400 hover:bg-gray-800'}`}><Settings className="w-4 h-4" /> <span>General</span></button>
               <button onClick={() => setSettingsTab('personalities')} className={`text-left px-4 py-3 rounded-lg flex items-center space-x-3 transition-colors ${settingsTab === 'personalities' ? 'bg-amber-900/20 text-amber-400 border border-amber-900' : 'text-gray-400 hover:bg-gray-800'}`}><Users className="w-4 h-4" /> <span>Cores</span></button>
               <button onClick={() => setSettingsTab('display')} className={`text-left px-4 py-3 rounded-lg flex items-center space-x-3 transition-colors ${settingsTab === 'display' ? 'bg-purple-900/20 text-purple-400 border border-purple-900' : 'text-gray-400 hover:bg-gray-800'}`}><Palette className="w-4 h-4" /> <span>Display</span></button>
               <button onClick={() => setSettingsTab('link')} className={`text-left px-4 py-3 rounded-lg flex items-center space-x-3 transition-colors ${settingsTab === 'link' ? 'bg-green-900/20 text-green-400 border border-green-900' : 'text-gray-400 hover:bg-gray-800'}`}><Link className="w-4 h-4" /> <span>Neural Link</span></button>
               <div className="flex-1" />
               <button onClick={handleOpenKeySelector} className="px-4 py-3 text-cyan-500 hover:text-cyan-400 text-left text-xs uppercase tracking-widest font-mono flex items-center gap-2">
                 <Key className="w-4 h-4" /> Change API Key
               </button>
               <button onClick={() => setShowSettings(false)} className="px-4 py-3 text-gray-500 hover:text-white text-left text-sm uppercase tracking-widest font-mono">Exit</button>
            </div>

            <div className="flex-1 bg-[#050505] p-6 overflow-y-auto">
               {settingsTab === 'general' && (
                 <div className="space-y-8 animate-fade-in">
                    <div>
                      <h4 className="text-lg font-bold text-white border-b border-gray-800 pb-2 flex items-center uppercase tracking-wider"><Headphones className="w-4 h-4 mr-2" /> Audio Routing</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                        <div className="space-y-2">
                            <label className="block text-xs text-gray-500 uppercase font-mono tracking-widest">Input Source</label>
                            <select value={inputDeviceId} onChange={(e) => setInputDeviceId(e.target.value)} className="w-full bg-black border border-gray-700 rounded-xl p-3 text-sm text-white focus:border-cyan-500 outline-none">
                                <option value="">System Default</option>
                                {availableDevices.filter(d => d.kind === 'audioinput').map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
                            </select>
                        </div>
                        <div className="space-y-2">
                            <label className="block text-xs text-gray-500 uppercase font-mono tracking-widest">Output Target</label>
                            <select value={outputDeviceId} onChange={(e) => setOutputDeviceId(e.target.value)} className="w-full bg-black border border-gray-700 rounded-xl p-3 text-sm text-white focus:border-cyan-500 outline-none">
                                <option value="">System Default</option>
                                {availableDevices.filter(d => d.kind === 'audiooutput').map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
                            </select>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                        <div className="flex items-center justify-between p-4 bg-black border border-white/5 rounded-2xl">
                            <div><h5 className="font-bold text-white uppercase tracking-tighter text-sm">Auto-Reconnect Mode</h5><p className="text-[10px] text-gray-500">Automatically establish neural link on system wake.</p></div>
                            <button onClick={() => setAlwaysOn(!alwaysOn)} className={`w-12 h-6 rounded-full transition-colors relative ${alwaysOn ? 'bg-cyan-600' : 'bg-gray-700'}`}><div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${alwaysOn ? 'left-7' : 'left-1'}`} /></button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-4 bg-black border border-white/5 rounded-2xl space-y-2">
                                <label className="block text-xs text-gray-500 uppercase font-mono tracking-widest">Wake Word</label>
                                <input type="text" value={wakeWord} onChange={(e) => setWakeWord(e.target.value)} placeholder="e.g. EVA" className="w-full bg-black border border-gray-700 rounded-xl p-3 text-sm text-white focus:border-cyan-500 outline-none uppercase" />
                                <p className="text-[10px] text-gray-500">Word to start executing commands.</p>
                            </div>
                            <div className="p-4 bg-black border border-white/5 rounded-2xl space-y-2">
                                <label className="block text-xs text-gray-500 uppercase font-mono tracking-widest">Sleep Word</label>
                                <input type="text" value={sleepWord} onChange={(e) => setSleepWord(e.target.value)} placeholder="e.g. STOP SESSION" className="w-full bg-black border border-gray-700 rounded-xl p-3 text-sm text-white focus:border-cyan-500 outline-none uppercase" />
                                <p className="text-[10px] text-gray-500">Word to terminate the session.</p>
                            </div>
                        </div>
                    </div>
                 </div>
               )}

               {settingsTab === 'personalities' && (
                 <div className="space-y-6 animate-fade-in">
                   <div className="flex items-center justify-between">
                     <h4 className="text-lg font-bold text-white uppercase tracking-wider flex items-center"><Users className="w-5 h-5 mr-2 text-amber-500" /> Neural Core Library</h4>
                     <button onClick={() => setShowCharEditor(true)} className="flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-full text-xs font-bold uppercase tracking-widest transition-all"><Plus className="w-4 h-4" /> Construct Core</button>
                   </div>
                   
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                     {allCharacters.map(char => (
                       <div key={char.id} className={`group relative p-4 rounded-2xl border transition-all cursor-pointer ${activeCharacter.id === char.id ? `border-${char.themeColor}-500 bg-${char.themeColor}-900/10` : 'border-white/5 bg-black/40 hover:border-white/20'}`} onClick={() => setActiveCharacter(char)}>
                         <div className="flex items-center justify-between mb-2">
                           <h5 className={`font-bold uppercase tracking-widest text-sm ${activeCharacter.id === char.id ? `text-${char.themeColor}-400` : 'text-white'}`}>{char.name}</h5>
                           {customCharacters.some(c => c.id === char.id) && (
                             <button onClick={(e) => { e.stopPropagation(); deleteCharacter(char.id); }} className="p-1 text-gray-500 hover:text-red-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                           )}
                         </div>
                         <p className="text-[10px] text-gray-500 line-clamp-2 italic">{char.description}</p>
                         <div className="mt-3 flex items-center justify-between">
                            <span className="text-[8px] font-mono text-gray-600 uppercase tracking-widest">Voice: {char.voiceName}</span>
                            {activeCharacter.id === char.id && <div className={`w-2 h-2 rounded-full bg-${char.themeColor}-500 shadow-[0_0_8px_rgba(0,0,0,0.5)]`} />}
                         </div>
                       </div>
                     ))}
                   </div>

                   {showCharEditor && (
                     <div className="mt-8 p-6 bg-black/60 border border-amber-500/30 rounded-3xl animate-in zoom-in-95 duration-300">
                        <div className="flex items-center justify-between mb-6">
                           <h4 className="font-bold text-amber-400 uppercase tracking-widest">Initialize New Core</h4>
                           <button onClick={() => setShowCharEditor(false)}><X className="w-5 h-5 text-gray-500 hover:text-white" /></button>
                        </div>
                        <div className="space-y-4">
                           <div className="grid grid-cols-2 gap-4">
                             <div className="space-y-2">
                                <label className="text-[10px] font-mono text-gray-500 uppercase">Core ID Name</label>
                                <input type="text" value={newChar.name} onChange={e => setNewChar({...newChar, name: e.target.value})} className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:border-amber-500 outline-none" placeholder="e.g. NOVA" />
                             </div>
                             <div className="space-y-2">
                                <label className="text-[10px] font-mono text-gray-500 uppercase">Voice Profile</label>
                                <select value={newChar.voiceName} onChange={e => setNewChar({...newChar, voiceName: e.target.value as VoiceName})} className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:border-amber-500 outline-none">
                                  {VOICE_LIBRARY.map(v => <option key={v.name} value={v.name}>{v.name} ({v.gender})</option>)}
                                </select>
                             </div>
                           </div>
                           <div className="space-y-2">
                              <label className="text-[10px] font-mono text-gray-500 uppercase">Neural Directives</label>
                              <textarea value={newChar.systemInstruction} onChange={e => setNewChar({...newChar, systemInstruction: e.target.value})} className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm h-24 resize-none focus:border-amber-500 outline-none" placeholder="Define behavior, personality traits, and tactical scope..." />
                           </div>
                           <button onClick={saveCustomCharacter} className="w-full py-4 bg-amber-600 hover:bg-amber-500 text-white rounded-2xl font-bold uppercase text-[10px] tracking-widest transition-all">Establish Core</button>
                        </div>
                     </div>
                   )}
                 </div>
               )}

               {settingsTab === 'display' && (
                 <div className="space-y-8 animate-fade-in">
                   <div>
                     <h4 className="text-lg font-bold text-white border-b border-gray-800 pb-2 flex items-center uppercase tracking-wider"><Palette className="w-5 h-5 mr-2 text-purple-500" /> Interface Aesthetics</h4>
                     <p className="text-[10px] text-gray-500 mt-2">Adjust visual telemetry and performance profiles.</p>
                   </div>
                   
                   <div className="space-y-4">
                     {[
                       { id: 'turbo', label: 'Turbo Latency Protocol', sub: 'Zero-buffer rendering for instantaneous visual feedback.', state: isLowLatency, set: setIsLowLatency, icon: <Zap className="w-4 h-4" /> },
                       { id: 'eco', label: 'Eco-System Profile', sub: 'Optimized rendering to preserve system resources.', state: isEcoMode, set: setIsEcoMode, icon: <Leaf className="w-4 h-4" /> },
                       { id: 'widget', label: 'Telemetry Widget', sub: 'Overlay status window for system-wide monitoring.', state: showWidget, set: setShowWidget, icon: <Activity className="w-4 h-4" /> },
                       { id: 'bandwidth', label: 'Low-Bandwidth Uplink', sub: 'Compressed data streams for unstable connections.', state: isLowBandwidth, set: setIsLowBandwidth, icon: <WifiOff className="w-4 h-4" /> }
                     ].map(item => (
                       <div key={item.id} className="flex items-center justify-between p-4 bg-black border border-white/5 rounded-2xl hover:bg-white/[0.02] transition-colors group">
                         <div className="flex items-center gap-3">
                            <div className={`p-2 rounded-lg ${item.state ? 'bg-purple-900/20 text-purple-400' : 'bg-gray-800 text-gray-500'}`}>{item.icon}</div>
                            <div>
                               <h5 className="font-bold text-white uppercase tracking-tighter text-sm">{item.label}</h5>
                               <p className="text-[10px] text-gray-500">{item.sub}</p>
                            </div>
                         </div>
                         <button onClick={() => item.set(!item.state)} className={`w-12 h-6 rounded-full transition-colors relative ${item.state ? 'bg-purple-600' : 'bg-gray-700'}`}>
                           <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-md transition-all ${item.state ? 'left-7' : 'left-1'}`} />
                         </button>
                       </div>
                     ))}
                   </div>
                 </div>
               )}

               {settingsTab === 'link' && (
                  <div className="space-y-8 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <div><h4 className="text-lg font-bold text-white uppercase tracking-wider mb-2">Neural Link Synchronization</h4><p className="text-xs text-gray-500">Securely pair auxiliary units and manage execution privileges.</p></div>
                      <Link className="w-8 h-8 text-green-500/50" />
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                       <div className={`p-6 rounded-2xl border ${role === 'host' ? 'bg-green-900/10 border-green-500/50' : 'bg-black/40 border-white/5 shadow-inner'}`}>
                          <div className="flex items-center gap-3 mb-4">
                            <Laptop className={`w-6 h-6 ${role === 'host' ? 'text-green-400' : 'text-gray-600'}`} />
                            <h5 className="font-bold uppercase tracking-widest text-xs">Primary Unit</h5>
                          </div>
                          {role === 'host' ? (
                            <div className="space-y-4"><div className="p-4 bg-black border border-green-500/30 rounded-xl text-center shadow-lg"><span className="text-3xl font-display font-black tracking-[0.2em] text-green-400">{pairingCode}</span></div><button onClick={disconnectP2P} className="w-full py-2 text-xs text-gray-500 hover:text-red-400 uppercase tracking-widest transition-colors font-mono">Terminate Link</button></div>
                          ) : (
                            <button onClick={initializeHost} className="w-full py-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl font-bold uppercase text-[10px] tracking-widest transition-all shadow-lg hover:scale-[1.02] active:scale-95">Establish Primary Link</button>
                          )}
                       </div>
                       <div className={`p-6 rounded-2xl border ${role === 'remote' ? 'bg-purple-900/10 border-purple-500/50' : 'bg-black/40 border-white/5 shadow-inner'}`}>
                          <div className="flex items-center gap-3 mb-4">
                            <Tablet className={`w-6 h-6 ${role === 'remote' ? 'text-purple-400' : 'text-gray-600'}`} />
                            <h5 className="font-bold uppercase tracking-widest text-xs">Satellite Unit</h5>
                          </div>
                          <div className="space-y-4">
                             <input type="text" placeholder="ID..." value={remoteIdInput} onChange={(e) => setRemoteIdInput(e.target.value.toUpperCase())} className="w-full bg-black border border-white/10 rounded-xl p-3 text-center font-display tracking-[0.2em] text-lg focus:border-purple-500 outline-none transition-colors shadow-inner" />
                             <button onClick={() => connectToHost(remoteIdInput)} disabled={!remoteIdInput} className="w-full py-4 bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white rounded-xl font-bold uppercase text-[10px] tracking-widest transition-all shadow-lg hover:scale-[1.02] active:scale-95">Link Satellite</button>
                          </div>
                       </div>
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-center gap-2 mb-2">
                        <ShieldCheck className="w-4 h-4 text-green-500" />
                        <h4 className="text-xs font-mono uppercase tracking-[0.2em] text-gray-400">Tactical Control Privileges</h4>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <button onClick={() => toggleLinkPermission('allowUrl')} className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${linkPermissions.allowUrl ? 'bg-green-500/10 border-green-500/50 text-green-400' : 'bg-black/40 border-white/5 text-gray-600'}`}>
                          <Globe className="w-5 h-5" />
                          <span className="text-[10px] font-bold uppercase tracking-widest">Web Uplink</span>
                          <div className={`text-[8px] px-2 py-0.5 rounded ${linkPermissions.allowUrl ? 'bg-green-500 text-black' : 'bg-gray-800'}`}>{linkPermissions.allowUrl ? 'GRANTED' : 'REVOKED'}</div>
                        </button>
                        <button onClick={() => toggleLinkPermission('allowMedia')} className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${linkPermissions.allowMedia ? 'bg-green-500/10 border-green-500/50 text-green-400' : 'bg-black/40 border-white/5 text-gray-600'}`}>
                          <Music className="w-5 h-5" />
                          <span className="text-[10px] font-bold uppercase tracking-widest">Media Control</span>
                          <div className={`text-[8px] px-2 py-0.5 rounded ${linkPermissions.allowMedia ? 'bg-green-500 text-black' : 'bg-gray-800'}`}>{linkPermissions.allowMedia ? 'GRANTED' : 'REVOKED'}</div>
                        </button>
                        <button onClick={() => toggleLinkPermission('allowApps')} className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${linkPermissions.allowApps ? 'bg-green-500/10 border-green-500/50 text-green-400' : 'bg-black/40 border-white/5 text-gray-600'}`}>
                          <AppWindow className="w-5 h-5" />
                          <span className="text-[10px] font-bold uppercase tracking-widest">App Launch</span>
                          <div className={`text-[8px] px-2 py-0.5 rounded ${linkPermissions.allowApps ? 'bg-green-500 text-black' : 'bg-gray-800'}`}>{linkPermissions.allowApps ? 'GRANTED' : 'REVOKED'}</div>
                        </button>
                      </div>
                    </div>
                  </div>
               )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;