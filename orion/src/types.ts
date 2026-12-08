export type Theme = 'dark' | 'light';

export type AIProvider = 'local-demo' | 'openai' | 'gemini' | 'opencode' | 'anthropic';

export interface Attachment {
  id: string;
  name: string;
  size: string;
  type: string;
  dataUrl?: string;
  textContent?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  attachments?: Attachment[];
  isError?: boolean;
  webSearchUsed?: boolean;
  voiceUsed?: boolean;
}

export interface Chat {
  id: string;
  title: string;
  model: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  isPinned?: boolean;
}

export interface AIModel {
  id: string;
  name: string;
  badge: string;
  provider: AIProvider;
  apiModelId?: string;
  description: string;
}

export interface AppSettings {
  provider: AIProvider;
  apiKey: string;
  customBaseUrl: string;
  customModel: string;
  systemPrompt: string;
  temperature: number;
  reducedMotion: boolean;
  streamResponses: boolean;
  sendOnEnter: boolean;
  userName: string;
  userEmail: string;
  userPlan: string;
}
