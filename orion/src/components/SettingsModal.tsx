import { useState } from 'react';
import {
  X,
  Sun,
  Moon,
  Cpu,
  User,
  Sliders,
  Keyboard,
  Trash2,
  Check,
  Sparkles,
} from 'lucide-react';
import type { AIProvider, AppSettings, Theme } from '../types';

export type SettingsTab =
  | 'general'
  | 'models'
  | 'personalization'
  | 'shortcuts'
  | 'account';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
  theme: Theme;
  onToggleTheme: () => void;
  onClearAllChats: () => void;
}

export default function SettingsModal({
  isOpen,
  initialTab = 'general',
  onClose,
  settings,
  onSave,
  theme,
  onToggleTheme,
  onClearAllChats,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [savedToast, setSavedToast] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(localSettings);
    setSavedToast(true);
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 350);
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: 'General', icon: <Sliders size={14} /> },
    { id: 'models', label: 'Models & API', icon: <Cpu size={14} /> },
    { id: 'personalization', label: 'Personalization', icon: <Sparkles size={14} /> },
    { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard size={14} /> },
    { id: 'account', label: 'Account', icon: <User size={14} /> },
  ];

  const shortcuts = [
    { keys: 'Ctrl + N', action: 'Start a new conversation' },
    { keys: 'Ctrl + B', action: 'Toggle left sidebar' },
    { keys: 'Ctrl + ,', action: 'Open Settings' },
    { keys: 'Enter', action: 'Send message (when enabled)' },
    { keys: 'Shift + Enter', action: 'Insert new line in composer' },
    { keys: 'Esc', action: 'Close modal or cancel rename' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
      <div
        className="rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col border max-h-[88dvh]"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 border-b shrink-0"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <h2 className="font-semibold text-sm tracking-tight">OPSai Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg transition cursor-pointer hover:opacity-75 border"
            style={{
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--hover-bg)',
              borderColor: 'var(--border-color)',
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} className="flex flex-col sm:flex-row flex-1 min-h-0">
          {/* Left Tab Nav */}
          <div
            className="sm:w-44 p-2.5 flex sm:flex-col gap-1 overflow-x-auto border-b sm:border-b-0 sm:border-r shrink-0"
            style={{ borderColor: 'var(--border-color)' }}
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--active-bg)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          <div className="flex-1 p-5 overflow-y-auto flex flex-col justify-between gap-5 text-xs">
            {activeTab === 'general' && (
              <div className="flex flex-col gap-4">
                {/* Appearance */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Appearance</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Switch between pure black Dark and crisp Light theme
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                    }}
                  >
                    {theme === 'dark' ? <Moon size={13} /> : <Sun size={13} />}
                    <span className="capitalize">{theme}</span>
                  </button>
                </div>

                {/* Reduced Motion */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Reduced Motion</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Pause continuous cloud ribbon animations for accessibility
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLocalSettings({
                        ...localSettings,
                        reducedMotion: !localSettings.reducedMotion,
                      })
                    }
                    className="w-10 h-5 rounded-full p-0.5 transition flex items-center cursor-pointer border"
                    style={{
                      backgroundColor: localSettings.reducedMotion
                        ? 'var(--text-primary)'
                        : 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                      justifyContent: localSettings.reducedMotion
                        ? 'flex-end'
                        : 'flex-start',
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{
                        backgroundColor: localSettings.reducedMotion
                          ? 'var(--bg-main)'
                          : 'var(--text-secondary)',
                      }}
                    />
                  </button>
                </div>

                {/* Stream Responses */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Stream Responses</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Display AI responses token-by-token as they generate
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLocalSettings({
                        ...localSettings,
                        streamResponses: !localSettings.streamResponses,
                      })
                    }
                    className="w-10 h-5 rounded-full p-0.5 transition flex items-center cursor-pointer border"
                    style={{
                      backgroundColor: localSettings.streamResponses
                        ? 'var(--text-primary)'
                        : 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                      justifyContent: localSettings.streamResponses
                        ? 'flex-end'
                        : 'flex-start',
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{
                        backgroundColor: localSettings.streamResponses
                          ? 'var(--bg-main)'
                          : 'var(--text-secondary)',
                      }}
                    />
                  </button>
                </div>

                {/* Send on Enter */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Enter to Send</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Press Enter to send (Shift+Enter for new line)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLocalSettings({
                        ...localSettings,
                        sendOnEnter: !localSettings.sendOnEnter,
                      })
                    }
                    className="w-10 h-5 rounded-full p-0.5 transition flex items-center cursor-pointer border"
                    style={{
                      backgroundColor: localSettings.sendOnEnter
                        ? 'var(--text-primary)'
                        : 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                      justifyContent: localSettings.sendOnEnter
                        ? 'flex-end'
                        : 'flex-start',
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{
                        backgroundColor: localSettings.sendOnEnter
                          ? 'var(--bg-main)'
                          : 'var(--text-secondary)',
                      }}
                    />
                  </button>
                </div>

                {/* Clear Conversation History */}
                <div
                  className="pt-3 border-t flex items-center justify-between"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div>
                    <div className="font-medium">Clear Conversation History</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Permanently remove all saved chats from this device
                    </div>
                  </div>
                  {confirmClear ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllChats();
                          setConfirmClear(false);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-red-500 text-white font-medium cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-2.5 py-1.5 rounded-xl border cursor-pointer"
                        style={{ borderColor: 'var(--border-color)' }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-red-400 cursor-pointer hover:bg-red-500/10"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <Trash2 size={13} />
                      <span>Clear All</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'models' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="font-medium">AI Provider</label>
                  <select
                    value={localSettings.provider}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        provider: e.target.value as AIProvider,
                      })
                    }
                    className="rounded-xl px-3 py-2.5 outline-none border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="local-demo">OPSai Local Workspace (No API key needed)</option>
                    <option value="openai">OpenAI (GPT-4o / o-series)</option>
                    <option value="gemini">Google Gemini (Gemini 2.0 Flash)</option>
                    <option value="opencode">OpenCode / NVIDIA AI (OpenAI-Compatible)</option>
                    <option value="anthropic">Anthropic (Modular adapter)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-medium">API Key</label>
                  <input
                    type="password"
                    placeholder={
                      localSettings.provider === 'opencode'
                        ? 'nvapi-... or OpenCode key'
                        : 'sk-... or AIza...'
                    }
                    value={localSettings.apiKey}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, apiKey: e.target.value })
                    }
                    className="rounded-xl px-3.5 py-2.5 outline-none border"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                    Stored locally on your device. Never sent anywhere except your selected provider.
                  </span>
                </div>

                {localSettings.provider === 'opencode' && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <label className="font-medium">Endpoint Base URL (OpenCode / NVIDIA NIM)</label>
                      <input
                        type="text"
                        placeholder="https://integrate.api.nvidia.com/v1"
                        value={localSettings.customBaseUrl}
                        onChange={(e) =>
                          setLocalSettings({
                            ...localSettings,
                            customBaseUrl: e.target.value,
                          })
                        }
                        className="rounded-xl px-3.5 py-2.5 outline-none border font-mono text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-main)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="font-medium">Model ID</label>
                      <input
                        type="text"
                        placeholder="nvidia/llama-3.1-nemotron-70b-instruct"
                        value={localSettings.customModel}
                        onChange={(e) =>
                          setLocalSettings({
                            ...localSettings,
                            customModel: e.target.value,
                          })
                        }
                        className="rounded-xl px-3.5 py-2.5 outline-none border font-mono text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-main)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                        Examples: nvidia/llama-3.1-nemotron-70b-instruct, deepseek-ai/deepseek-r1, meta/llama-3.3-70b-instruct
                      </span>
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between items-center">
                    <label className="font-medium">Temperature</label>
                    <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {localSettings.temperature}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={localSettings.temperature}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        temperature: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-white cursor-pointer"
                  />
                </div>
              </div>
            )}

            {activeTab === 'personalization' && (
              <div className="flex flex-col gap-3">
                <label className="font-medium">Custom System Instructions</label>
                <textarea
                  rows={6}
                  placeholder="How should OPSai respond to you?"
                  value={localSettings.systemPrompt}
                  onChange={(e) =>
                    setLocalSettings({ ...localSettings, systemPrompt: e.target.value })
                  }
                  className="rounded-xl p-3 outline-none border resize-none leading-relaxed"
                  style={{
                    backgroundColor: 'var(--bg-main)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
                <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  Applied as the system prompt when communicating with connected AI providers.
                </span>
              </div>
            )}

            {activeTab === 'shortcuts' && (
              <div className="flex flex-col gap-2">
                {shortcuts.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between py-2 px-3 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{item.action}</span>
                    <kbd
                      className="font-mono text-[11px] px-2 py-0.5 rounded border"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'account' && (
              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="font-medium">Display Name</label>
                  <input
                    type="text"
                    value={localSettings.userName}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, userName: e.target.value })
                    }
                    className="rounded-xl px-3.5 py-2 outline-none border"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-medium">Email</label>
                  <input
                    type="email"
                    value={localSettings.userEmail}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, userEmail: e.target.value })
                    }
                    className="rounded-xl px-3.5 py-2 outline-none border"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-medium">Workspace Plan</label>
                  <input
                    type="text"
                    value={localSettings.userPlan}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, userPlan: e.target.value })
                    }
                    className="rounded-xl px-3.5 py-2 outline-none border"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      borderColor: 'var(--border-color)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Footer Save Row */}
            <div
              className="flex justify-end gap-2 pt-3 border-t shrink-0"
              style={{ borderColor: 'var(--border-color)' }}
            >
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border transition cursor-pointer hover:opacity-80"
                style={{
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-secondary)',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-medium transition cursor-pointer"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-main)',
                }}
              >
                {savedToast && <Check size={13} />}
                <span>{savedToast ? 'Saved' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
