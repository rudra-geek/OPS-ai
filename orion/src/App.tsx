import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import LeftSidebar from './components/LeftSidebar';
import CenterWorkspace from './components/CenterWorkspace';
import DesktopPet from './components/DesktopPet';
import SettingsModal, { type SettingsTab } from './components/SettingsModal';
import { AVAILABLE_MODELS, streamAIResponse } from './services/aiService';
import type {
  Chat,
  Message,
  AppSettings,
  Theme,
  Attachment,
} from './types';

const INITIAL_SETTINGS: AppSettings = {
  provider: 'local-demo',
  apiKey: '',
  customBaseUrl: 'https://integrate.api.nvidia.com/v1',
  customModel: 'nvidia/llama-3.1-nemotron-70b-instruct',
  systemPrompt: 'You are OPSai, a minimal, precise, and professional AI assistant.',
  temperature: 0.7,
  reducedMotion: false,
  streamResponses: true,
  sendOnEnter: true,
  userName: 'Workspace User',
  userEmail: 'user@opsai.local',
  userPlan: 'OPSai Workspace',
};

function createEmptyChat(model = 'ops-core'): Chat {
  const now = Date.now();
  return {
    id: now.toString(),
    title: 'New Conversation',
    model,
    createdAt: now,
    updatedAt: now,
    isPinned: false,
    messages: [],
  };
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('opsai_theme') || localStorage.getItem('orion_theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });

  useEffect(() => {
    localStorage.setItem('opsai_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const [isLeftCollapsed, setIsLeftCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isPetOpen, setIsPetOpen] = useState(false);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const isStandalonePet =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'pet';

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved =
      localStorage.getItem('opsai_settings') || localStorage.getItem('orion_settings');
    if (saved) {
      try {
        return { ...INITIAL_SETTINGS, ...JSON.parse(saved) };
      } catch {
        // fallback
      }
    }
    return INITIAL_SETTINGS;
  });

  const [chats, setChats] = useState<Chat[]>(() => {
    const saved = localStorage.getItem('opsai_chats') || localStorage.getItem('orion_chats');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // fallback
      }
    }
    return [createEmptyChat()];
  });

  const [activeChatId, setActiveChatId] = useState<string>(() => chats[0]?.id || '');
  const [isAiTyping, setIsAiTyping] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    localStorage.setItem('opsai_chats', JSON.stringify(chats));
  }, [chats]);

  useEffect(() => {
    localStorage.setItem('opsai_settings', JSON.stringify(settings));
  }, [settings]);

  const activeChat = chats.find((c) => c.id === activeChatId) || chats[0];

  const handleNewChat = () => {
    const next = createEmptyChat(activeChat?.model || 'ops-core');
    setChats((prev) => [next, ...prev]);
    setActiveChatId(next.id);
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsLeftCollapsed((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setSettingsTab('general');
        setIsSettingsOpen(true);
      } else if (e.key === 'Escape' && isSettingsOpen) {
        setIsSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleDeleteChat = (chatId: string) => {
    const updated = chats.filter((c) => c.id !== chatId);
    if (updated.length === 0) {
      const fresh = createEmptyChat(activeChat?.model || 'ops-core');
      setChats([fresh]);
      setActiveChatId(fresh.id);
      return;
    }
    setChats(updated);
    if (activeChatId === chatId) {
      setActiveChatId(updated[0].id);
    }
  };

  const handleRenameChat = (chatId: string, newTitle: string) => {
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, title: newTitle, updatedAt: Date.now() } : c))
    );
  };

  const handleTogglePinChat = (chatId: string) => {
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, isPinned: !c.isPinned } : c))
    );
  };

  const handleClearAllChats = () => {
    abortControllerRef.current?.abort();
    setIsAiTyping(false);
    const fresh = createEmptyChat(activeChat?.model || 'ops-core');
    setChats([fresh]);
    setActiveChatId(fresh.id);
  };

  const handleSelectModel = (modelId: string) => {
    const chosen = AVAILABLE_MODELS.find((m) => m.id === modelId);
    setChats((prev) =>
      prev.map((c) => (c.id === activeChat.id ? { ...c, model: modelId } : c))
    );
    if (chosen) {
      setSettings((prev) => ({
        ...prev,
        provider: chosen.provider,
        customModel:
          chosen.provider === 'opencode' && chosen.apiModelId
            ? chosen.apiModelId
            : prev.customModel,
      }));
    }
  };

  const runAssistantStream = async (
    targetChatId: string,
    conversationMessages: Message[],
    modelId: string,
    webSearch: boolean
  ) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const assistantMsgId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const timestamp = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    setIsAiTyping(true);

    try {
      await streamAIResponse({
        messages: conversationMessages,
        modelId,
        settings,
        webSearch,
        signal: controller.signal,
        onChunk: (partialText) => {
          setChats((prev) =>
            prev.map((c) => {
              if (c.id !== targetChatId) return c;
              const exists = c.messages.some((m) => m.id === assistantMsgId);
              if (!exists) {
                return {
                  ...c,
                  updatedAt: Date.now(),
                  messages: [
                    ...c.messages,
                    {
                      id: assistantMsgId,
                      role: 'assistant',
                      content: partialText,
                      timestamp,
                    },
                  ],
                };
              }
              return {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: partialText } : m
                ),
              };
            })
          );
        },
      });
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        const errorText = err?.message || 'Failed to generate response.';
        setChats((prev) =>
          prev.map((c) => {
            if (c.id !== targetChatId) return c;
            const exists = c.messages.some((m) => m.id === assistantMsgId);
            if (!exists) {
              return {
                ...c,
                messages: [
                  ...c.messages,
                  {
                    id: assistantMsgId,
                    role: 'assistant',
                    content: errorText,
                    timestamp,
                    isError: true,
                  },
                ],
              };
            }
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: errorText, isError: true }
                  : m
              ),
            };
          })
        );
      }
    } finally {
      setIsAiTyping(false);
    }
  };

  const handleSendMessage = (
    content: string,
    webSearch: boolean,
    voiceMode: boolean,
    attachments: Attachment[] = []
  ) => {
    if (!content.trim() && attachments.length === 0) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: attachments.length > 0 ? attachments : undefined,
      webSearchUsed: webSearch,
      voiceUsed: voiceMode,
    };

    const isFirstMessage = activeChat.messages.length === 0;
    const titleSource = content.trim() || attachments[0]?.name || 'New Conversation';
    const newTitle = isFirstMessage
      ? titleSource.slice(0, 28) + (titleSource.length > 28 ? '...' : '')
      : activeChat.title;

    const updatedMessages = [...activeChat.messages, userMessage];

    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? { ...c, title: newTitle, updatedAt: Date.now(), messages: updatedMessages }
          : c
      )
    );

    void runAssistantStream(activeChat.id, updatedMessages, activeChat.model, webSearch);
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
    setIsAiTyping(false);
  };

  const handleRegenerate = (assistantMessageId: string) => {
    const idx = activeChat.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx === -1) return;
    const trimmed = activeChat.messages.slice(0, idx);
    setChats((prev) =>
      prev.map((c) => (c.id === activeChat.id ? { ...c, messages: trimmed } : c))
    );
    const lastUser = [...trimmed].reverse().find((m) => m.role === 'user');
    void runAssistantStream(
      activeChat.id,
      trimmed,
      activeChat.model,
      Boolean(lastUser?.webSearchUsed)
    );
  };

  const handleEditAndResend = (userMessageId: string, newContent: string) => {
    const idx = activeChat.messages.findIndex((m) => m.id === userMessageId);
    if (idx === -1) return;
    const editedMsg: Message = {
      ...activeChat.messages[idx],
      content: newContent,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const updatedMessages = [...activeChat.messages.slice(0, idx), editedMsg];
    setChats((prev) =>
      prev.map((c) => (c.id === activeChat.id ? { ...c, messages: updatedMessages } : c))
    );
    void runAssistantStream(
      activeChat.id,
      updatedMessages,
      activeChat.model,
      Boolean(editedMsg.webSearchUsed)
    );
  };

  if (isStandalonePet) {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-pet-mode', 'true');
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
    }
    return (
      <DesktopPet
        settings={settings}
        selectedModel={activeChat.model}
        standaloneWindow
        onClose={() => window.opsaiDesktop?.closePet?.()}
      />
    );
  }

  return (
    <div
      className="h-[100dvh] w-screen overflow-hidden flex"
      style={{
        backgroundColor: 'var(--bg-main)',
        color: 'var(--text-primary)',
      }}
    >
      <LeftSidebar
        isCollapsed={isLeftCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onToggleCollapse={() => setIsLeftCollapsed(!isLeftCollapsed)}
        chats={chats}
        activeChatId={activeChat.id}
        onSelectChat={setActiveChatId}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        onTogglePinChat={handleTogglePinChat}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSettings={(tab = 'general') => {
          setSettingsTab(tab);
          setIsSettingsOpen(true);
        }}
        reducedMotion={settings.reducedMotion}
        userName={settings.userName}
        userEmail={settings.userEmail}
        userPlan={settings.userPlan}
      />

      <CenterWorkspace
        messages={activeChat.messages}
        onSendMessage={handleSendMessage}
        onStopGeneration={handleStopGeneration}
        onRegenerate={handleRegenerate}
        onEditAndResend={handleEditAndResend}
        isAiTyping={isAiTyping}
        isLeftCollapsed={isLeftCollapsed}
        onToggleLeftCollapse={() => setIsLeftCollapsed(!isLeftCollapsed)}
        onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        selectedModel={activeChat.model}
        onSelectModel={handleSelectModel}
        reducedMotion={settings.reducedMotion}
        sendOnEnter={settings.sendOnEnter}
        onOpenModelSettings={() => {
          setSettingsTab('models');
          setIsSettingsOpen(true);
        }}
        isPetOpen={isPetOpen || Boolean(pipContainer)}
        onLaunchPet={async () => {
          if (window.opsaiDesktop?.launchPet) {
            await window.opsaiDesktop.launchPet();
            return;
          }

          // Toggle off if Document PiP is already open
          if (pipWindowRef.current && !pipWindowRef.current.closed) {
            pipWindowRef.current.close();
            pipWindowRef.current = null;
            setPipContainer(null);
            return;
          }

          // Use Chrome/Edge Document Picture-in-Picture for a true always-on-top OS window
          const docPip = (window as unknown as {
            documentPictureInPicture?: {
              requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
            };
          }).documentPictureInPicture;

          if (docPip?.requestWindow) {
            try {
              const pipWin = await docPip.requestWindow({ width: 330, height: 340 });
              pipWindowRef.current = pipWin;
              pipWin.document.documentElement.setAttribute('data-theme', theme);
              pipWin.document.body.style.margin = '0';
              pipWin.document.body.style.background = 'var(--bg-main)';

              // Copy stylesheets into the PiP window so Tailwind & CSS vars work
              for (const sheet of Array.from(document.styleSheets)) {
                try {
                  const cssText = Array.from(sheet.cssRules)
                    .map((r) => r.cssText)
                    .join('\n');
                  const styleEl = pipWin.document.createElement('style');
                  styleEl.textContent = cssText;
                  pipWin.document.head.appendChild(styleEl);
                } catch {
                  if (sheet.href) {
                    const link = pipWin.document.createElement('link');
                    link.rel = 'stylesheet';
                    link.href = sheet.href;
                    pipWin.document.head.appendChild(link);
                  }
                }
              }

              const mount = pipWin.document.createElement('div');
              pipWin.document.body.appendChild(mount);
              setPipContainer(mount);

              pipWin.addEventListener('pagehide', () => {
                pipWindowRef.current = null;
                setPipContainer(null);
              });
              return;
            } catch {
              // Fall through to popup / overlay
            }
          }

          setIsPetOpen((prev) => !prev);
        }}
      />

      {pipContainer &&
        createPortal(
          <DesktopPet
            settings={settings}
            selectedModel={activeChat.model}
            standaloneWindow
            onClose={() => {
              pipWindowRef.current?.close();
              pipWindowRef.current = null;
              setPipContainer(null);
            }}
          />,
          pipContainer
        )}

      {isPetOpen && !isStandalonePet && !pipContainer && (
        <DesktopPet
          settings={settings}
          selectedModel={activeChat.model}
          onClose={() => setIsPetOpen(false)}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          isOpen={isSettingsOpen}
          initialTab={settingsTab}
          onClose={() => setIsSettingsOpen(false)}
          settings={settings}
          onSave={setSettings}
          theme={theme}
          onToggleTheme={toggleTheme}
          onClearAllChats={handleClearAllChats}
        />
      )}
    </div>
  );
}
