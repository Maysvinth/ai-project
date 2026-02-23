
export interface Message {
  id: string;
  role: 'user' | 'model' | 'system';
  text: string;
  timestamp: Date;
  sources?: { title: string; uri: string }[];
}

export interface LinkPermissions {
  allowUrl: boolean;
  allowMedia: boolean;
  allowApps: boolean;
}

export type VoiceName = 
  // Originals & Core
  'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr' | 'Aoede' | 'Leda' | 'Lynx' | 'Orion' | 'Vega' |
  // Human-Like & Rude Males
  'Elias' | 'Julian' | 'Silas' | 'Arthur' | 'Felix' | 'Axel' | 'Kane' | 'Liam' | 'Spike' | 'Nico' | 'Dante' | 'Rocco' |
  // Human-Like & Rude Females
  'Clara' | 'Elena' | 'Seraphina' | 'Margot' | 'Naomi' | 'Viper' | 'Zoe' | 'Ava' | 'Luna' | 'Tess' | 'Morgan' | 'Katana' |
  // Generic / Custom IDs
  string;

export interface CharacterProfile {
  id: string;
  name: string;
  voiceName: VoiceName;
  description: string;
  systemInstruction: string;
  themeColor: string; // Tailwind color class prefix
  visualizerColor: string; // Hex code for canvas
}

export interface VoiceOption {
  name: VoiceName;
  gender: 'Male' | 'Female';
  description: string;
  themeColor: string; 
  hexColor: string; 
}

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface AudioVisualizerState {
  volume: number;
}

export type DeviceRole = 'host' | 'remote' | 'standalone';

export interface VoiceShortcut {
  id: string;
  phrase: string;
  actions: {
    action: 'open_url' | 'media_control' | 'close_app';
    query: string;
  }[];
}

export interface RemoteCommandPacket {
  type: 'COMMAND' | 'SEQUENCE';
  payload: {
    action?: 'open_url' | 'play_music' | 'play_video' | 'open_app' | 'media_control' | 'close_app';
    query?: string;
    sequence?: {
      action: 'open_url' | 'media_control' | 'close_app';
      query: string;
    }[];
  };
}
