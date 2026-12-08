import { useState, useRef, useEffect } from 'react';
import {
  PanelLeftOpen,
  Paperclip,
  Globe,
  ArrowUp,
  Square,
  Copy,
  Check,
  Mic,
  MicOff,
  ChevronDown,
  X,
  FileText,
  RotateCcw,
  Pencil,
  AlertCircle,
  Bot,
} from 'lucide-react';
import OpsCloudLogo from './OpsCloudLogo';
import MarkdownRenderer from './MarkdownRenderer';
import { AVAILABLE_MODELS } from '../services/aiService';
import type { Message, Attachment } from '../types';

interface CenterWorkspaceProps {
  messages: Message[];
  onSendMessage: (
    content: string,
    webSearch: boolean,
    voiceMode: boolean,
    attachments: Attachment[]
  ) => void;
  onStopGeneration: () => void;
  onRegenerate: (assistantMessageId: string) => void;
  onEditAndResend: (userMessageId: string, newContent: string) => void;
  isAiTyping: boolean;
  isLeftCollapsed: boolean;
  onToggleLeftCollapse: () => void;
  onOpenMobileSidebar: () => void;
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  reducedMotion: boolean;
  sendOnEnter: boolean;
  onOpenModelSettings: () => void;
  onLaunchPet: () => void;
  isPetOpen?: boolean;
}

export default function CenterWorkspace({
  messages,
  onSendMessage,
  onStopGeneration,
  onRegenerate,
  onEditAndResend,
  isAiTyping,
  isLeftCollapsed,
  onToggleLeftCollapse,
  onOpenMobileSidebar,
  selectedModel,
  onSelectModel,
  reducedMotion,
  sendOnEnter,
  onOpenModelSettings,
  onLaunchPet,
  isPetOpen = false,
}: CenterWorkspaceProps) {
  const [input, setInput] = useState('');
  const [webSearchActive, setWebSearchActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelDropdownRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeModel =
    AVAILABLE_MODELS.find((m) => m.id === selectedModel) || AVAILABLE_MODELS[0];

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isAiTyping]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        160
      )}px`;
    }
  }, [input]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        modelDropdownRef.current &&
        !modelDropdownRef.current.contains(e.target as Node)
      ) {
        setIsModelDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleVoiceAssistant = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError('Speech recognition is not supported in this environment.');
      setTimeout(() => setVoiceError(null), 3500);
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceError(null);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript.trim()) {
          setInput(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        setVoiceError(
          event.error === 'not-allowed'
            ? 'Microphone access denied. Please allow mic permission.'
            : `Voice error: ${event.error}`
        );
        setIsListening(false);
        setTimeout(() => setVoiceError(null), 3500);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const baseAttachment: Attachment = {
        id,
        name: file.name,
        size: formatFileSize(file.size),
        type: file.type || 'application/octet-stream',
      };

      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          setAttachments((prev) => [
            ...prev,
            { ...baseAttachment, dataUrl: reader.result as string },
          ]);
        };
        reader.readAsDataURL(file);
      } else {
        setAttachments((prev) => [...prev, baseAttachment]);
      }
    });

    e.target.value = '';
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSend = () => {
    if ((!input.trim() && attachments.length === 0) || isAiTyping) return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    onSendMessage(input.trim(), webSearchActive, isListening, attachments);
    setInput('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (sendOnEnter && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    } else if (!sendOnEnter && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const startEditMessage = (msg: Message) => {
    setEditingMsgId(msg.id);
    setEditingContent(msg.content);
  };

  const submitEditMessage = (msgId: string) => {
    if (!editingContent.trim()) return;
    onEditAndResend(msgId, editingContent.trim());
    setEditingMsgId(null);
    setEditingContent('');
  };

  const renderComposer = (isCentered: boolean = false) => (
    <div
      className={`rounded-2xl p-3 flex flex-col gap-2 transition-all border relative ${
        isCentered ? 'w-full' : ''
      }`}
      style={{
        backgroundColor: 'var(--composer-bg)',
        borderColor: 'var(--border-color)',
      }}
    >
      {voiceError && (
        <div
          className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] w-fit border"
          style={{
            backgroundColor: 'var(--hover-bg)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <AlertCircle size={12} />
          <span>{voiceError}</span>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-1 pt-0.5">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs max-w-[220px] border"
              style={{
                backgroundColor: 'var(--hover-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              {att.dataUrl ? (
                <img
                  src={att.dataUrl}
                  alt={att.name}
                  className="w-7 h-7 rounded-lg object-cover shrink-0"
                />
              ) : (
                <FileText size={14} className="shrink-0 opacity-75" />
              )}
              <div className="flex flex-col min-w-0">
                <span className="truncate font-medium text-[11px]">{att.name}</span>
                <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  {att.size}
                </span>
              </div>
              <button
                type="button"
                onClick={() => removeAttachment(att.id)}
                title="Remove attachment"
                className="p-0.5 rounded-full hover:opacity-75 transition cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,.txt,.md,.csv,.json,.doc,.docx"
        onChange={handleFileChange}
        className="hidden"
      />

      <textarea
        ref={textareaRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={
          isListening
            ? 'Listening to your voice... (Spoken words will appear here)'
            : 'Ask OPSai anything...'
        }
        className="w-full bg-transparent resize-none outline-none text-sm px-2 py-1.5 max-h-40 min-h-[38px] leading-relaxed"
        style={{ color: 'var(--text-primary)' }}
      />

      {/* Composer Toolbar */}
      <div className="flex items-center justify-between pt-1 px-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Attachment */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach files or images"
            className="w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer border hover:opacity-85"
            style={{
              backgroundColor:
                attachments.length > 0 ? 'var(--active-bg)' : 'var(--hover-bg)',
              borderColor: 'var(--border-color)',
              color:
                attachments.length > 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Paperclip size={14} />
          </button>

          {/* Web Search Toggle */}
          <button
            type="button"
            onClick={() => setWebSearchActive(!webSearchActive)}
            title="Toggle web search"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition cursor-pointer border hover:opacity-90"
            style={{
              backgroundColor: webSearchActive ? 'var(--text-primary)' : 'var(--hover-bg)',
              borderColor: 'var(--border-color)',
              color: webSearchActive ? 'var(--bg-main)' : 'var(--text-secondary)',
            }}
          >
            <Globe size={13} />
            <span className="text-[11px] font-medium">Search</span>
          </button>

          {/* Voice Input */}
          <button
            type="button"
            onClick={toggleVoiceAssistant}
            title={isListening ? 'Stop voice input' : 'Voice input'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition cursor-pointer border hover:opacity-90 ${
              isListening ? 'animate-pulse' : ''
            }`}
            style={{
              backgroundColor: isListening ? 'var(--text-primary)' : 'var(--hover-bg)',
              borderColor: 'var(--border-color)',
              color: isListening ? 'var(--bg-main)' : 'var(--text-secondary)',
            }}
          >
            {isListening ? (
              <>
                <MicOff size={13} />
                <span className="text-[11px] font-medium">Stop</span>
              </>
            ) : (
              <>
                <Mic size={13} />
                <span className="text-[11px] font-medium">Voice</span>
              </>
            )}
          </button>

          {/* Launch Desktop Pet */}
          <button
            type="button"
            onClick={onLaunchPet}
            title="Launch floating OPSai Pet over your screen"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition cursor-pointer border hover:opacity-90 select-none"
            style={{
              backgroundColor: isPetOpen ? 'var(--text-primary)' : 'var(--hover-bg)',
              borderColor: 'var(--border-color)',
              color: isPetOpen ? 'var(--bg-main)' : 'var(--text-secondary)',
            }}
          >
            <Bot size={13} />
            <span className="text-[11px] font-medium">Launch Pet</span>
          </button>
        </div>

        {/* Right controls: Model Selector + Send / Stop Button */}
        <div className="flex items-center gap-1.5">
          {/* Model Selector Dropdown in Searchbar */}
          <div className="relative" ref={modelDropdownRef}>
            <button
              type="button"
              onClick={() => setIsModelDropdownOpen(!isModelDropdownOpen)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer border hover:opacity-90"
              style={{
                backgroundColor: 'var(--hover-bg)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="font-semibold"
                style={{
                  fontFamily: "'Space Grotesk', 'Plus Jakarta Sans', sans-serif",
                }}
              >
                OPSai
              </span>
              <span style={{ color: 'var(--text-secondary)' }}>·</span>
              <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {activeModel.name}
              </span>
              <ChevronDown
                size={13}
                className={`transition-transform ${isModelDropdownOpen ? 'rotate-180' : ''}`}
                style={{ color: 'var(--text-secondary)' }}
              />
            </button>

            {isModelDropdownOpen && (
              <div
                className="absolute right-0 bottom-10 z-40 w-64 rounded-2xl p-1.5 shadow-2xl border flex flex-col gap-1"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                }}
              >
                {AVAILABLE_MODELS.map((model) => {
                  const isSelected = model.id === selectedModel;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => {
                        onSelectModel(model.id);
                        setIsModelDropdownOpen(false);
                      }}
                      className="flex items-start justify-between p-2.5 rounded-xl text-left transition cursor-pointer"
                      style={{
                        backgroundColor: isSelected ? 'var(--active-bg)' : 'transparent',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="flex flex-col gap-0.5 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium">{model.name}</span>
                          <span
                            className="text-[9px] px-1.5 py-0.5 rounded-full border"
                            style={{
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {model.badge}
                          </span>
                        </div>
                        <span
                          className="text-[10px] leading-snug"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {model.description}
                        </span>
                      </div>
                      {isSelected && <Check size={13} className="shrink-0 mt-0.5" />}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setIsModelDropdownOpen(false);
                    onOpenModelSettings();
                  }}
                  className="mt-0.5 pt-1.5 px-2.5 pb-1 text-[11px] text-left border-t transition cursor-pointer hover:opacity-80"
                  style={{
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Configure API provider in Settings →
                </button>
              </div>
            )}
          </div>

          {/* Send / Stop Button */}
          {isAiTyping ? (
            <button
              type="button"
              onClick={onStopGeneration}
              title="Stop generating"
              className="w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 border"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-main)',
                borderColor: 'var(--border-color)',
              }}
            >
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSend}
              disabled={!input.trim() && attachments.length === 0}
              title="Send message"
              className="w-8 h-8 rounded-full disabled:opacity-25 flex items-center justify-center transition cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-main)',
              }}
            >
              <ArrowUp size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <main
      className="h-[100dvh] flex flex-col justify-between overflow-hidden relative select-text flex-1 min-w-0"
      style={{ backgroundColor: 'var(--bg-main)' }}
    >
      {/* ── TOP HEADER ── */}
      <header
        className="h-12 flex items-center justify-between px-4 z-20 shrink-0 border-b"
        style={{
          backgroundColor: 'var(--bg-main)',
          borderColor: 'var(--border-color)',
        }}
      >
        <div className="flex items-center gap-2.5">
          {/* Mobile menu button */}
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            title="Open sidebar"
            className="md:hidden p-1.5 rounded-lg transition cursor-pointer hover:opacity-80 flex items-center justify-center border"
            style={{
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
            }}
          >
            <PanelLeftOpen size={16} />
          </button>

          {/* Desktop expand sidebar button */}
          {isLeftCollapsed && (
            <button
              type="button"
              onClick={onToggleLeftCollapse}
              title="Expand sidebar"
              className="hidden md:flex p-1.5 rounded-lg transition cursor-pointer hover:opacity-80 items-center justify-center border"
              style={{
                color: 'var(--text-secondary)',
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
              }}
            >
              <PanelLeftOpen size={16} />
            </button>
          )}

        </div>
      </header>

      {/* ── WORKSPACE CONTENT ── */}
      {messages.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-between px-4 py-8 overflow-y-auto">
          <div className="flex-1 flex flex-col items-center justify-center text-center max-w-xl w-full">
            <div className="mb-3">
              <OpsCloudLogo
                variant="hero"
                size={270}
                reducedMotion={reducedMotion}
              />
            </div>

            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight mb-2"
              style={{ color: 'var(--text-primary)' }}
            >
              What can I help with?
            </h1>

            <p
              className="text-xs sm:text-sm font-normal leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              Ask me anything. Explore ideas, write code and get things done.
            </p>
          </div>

          <div className="w-full max-w-3xl mx-auto pt-4 shrink-0">
            {renderComposer(true)}
            <p
              className="text-[10px] text-center mt-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              OPSai · Monochrome AI Workspace · Enter to send, Shift + Enter for new line
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 flex flex-col">
            <div className="max-w-5xl w-full mx-auto flex flex-col gap-6 pb-4">
              {messages.map((msg, idx) => {
                const isLastAssistant =
                  msg.role === 'assistant' && idx === messages.length - 1;
                const isEditing = editingMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 text-sm leading-relaxed group ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {/* Assistant Cloud Avatar */}
                    {msg.role === 'assistant' && (
                      <div className="shrink-0 mt-0.5">
                        <OpsCloudLogo
                          variant="inline"
                          size={32}
                          showText={false}
                          isThinking={isLastAssistant && isAiTyping}
                          reducedMotion={reducedMotion}
                        />
                      </div>
                    )}

                    <div
                      className={`flex flex-col gap-1.5 ${
                        msg.role === 'user' ? 'max-w-[82%] items-end' : 'flex-1 min-w-0'
                      }`}
                    >
                      {isEditing ? (
                        <div
                          className="w-full min-w-[260px] sm:min-w-[360px] rounded-2xl p-3 border flex flex-col gap-2"
                          style={{
                            backgroundColor: 'var(--bg-panel)',
                            borderColor: 'var(--border-color)',
                          }}
                        >
                          <textarea
                            autoFocus
                            rows={3}
                            value={editingContent}
                            onChange={(e) => setEditingContent(e.target.value)}
                            className="w-full bg-transparent outline-none resize-none text-sm"
                            style={{ color: 'var(--text-primary)' }}
                          />
                          <div className="flex justify-end gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="px-3 py-1 rounded-lg border cursor-pointer hover:opacity-80"
                              style={{
                                borderColor: 'var(--border-color)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => submitEditMessage(msg.id)}
                              className="px-3 py-1 rounded-lg font-medium cursor-pointer"
                              style={{
                                backgroundColor: 'var(--text-primary)',
                                color: 'var(--bg-main)',
                              }}
                            >
                              Save &amp; Resend
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`rounded-2xl text-sm ${
                            msg.role === 'user'
                              ? 'px-4 py-2.5 border'
                              : 'py-1'
                          }`}
                          style={
                            msg.role === 'user'
                              ? {
                                  backgroundColor: 'var(--user-bubble)',
                                  borderColor: 'var(--border-color)',
                                  color: 'var(--text-primary)',
                                }
                              : {
                                  color: msg.isError ? '#f87171' : 'var(--text-primary)',
                                }
                          }
                        >
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2">
                              {msg.attachments.map((att) =>
                                att.dataUrl ? (
                                  <img
                                    key={att.id}
                                    src={att.dataUrl}
                                    alt={att.name}
                                    className="max-h-44 rounded-xl object-cover border"
                                    style={{ borderColor: 'var(--border-color)' }}
                                  />
                                ) : (
                                  <div
                                    key={att.id}
                                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs border"
                                    style={{
                                      backgroundColor: 'var(--bg-panel)',
                                      borderColor: 'var(--border-color)',
                                    }}
                                  >
                                    <FileText size={13} className="shrink-0" />
                                    <span className="truncate max-w-[180px]">
                                      {att.name}
                                    </span>
                                    <span className="opacity-60 text-[10px]">
                                      {att.size}
                                    </span>
                                  </div>
                                )
                              )}
                            </div>
                          )}

                          {msg.content &&
                            (msg.role === 'assistant' ? (
                              <MarkdownRenderer content={msg.content} />
                            ) : (
                              <div className="whitespace-pre-wrap break-words">
                                {msg.content}
                              </div>
                            ))}
                        </div>
                      )}

                      {/* Message Action Bar */}
                      {!isEditing && (
                        <div
                          className={`flex items-center gap-2 px-1 text-[10px] ${
                            msg.role === 'user' ? 'justify-end' : 'justify-start'
                          }`}
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span>{msg.timestamp}</span>

                          {msg.content && (
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              title="Copy message"
                              className="opacity-0 group-hover:opacity-100 transition cursor-pointer p-1 rounded hover:bg-white/10"
                            >
                              {copiedId === msg.id ? (
                                <Check size={11} />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                          )}

                          {msg.role === 'user' && !isAiTyping && (
                            <button
                              type="button"
                              onClick={() => startEditMessage(msg)}
                              title="Edit and resend"
                              className="opacity-0 group-hover:opacity-100 transition cursor-pointer p-1 rounded hover:bg-white/10"
                            >
                              <Pencil size={11} />
                            </button>
                          )}

                          {isLastAssistant && !isAiTyping && (
                            <button
                              type="button"
                              onClick={() => onRegenerate(msg.id)}
                              title="Regenerate response"
                              className="opacity-0 group-hover:opacity-100 transition cursor-pointer p-1 rounded hover:bg-white/10 flex items-center gap-1"
                            >
                              <RotateCcw size={11} />
                              <span>Regenerate</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Loading Indicator using Animated OPSai Cloud */}
              {isAiTyping &&
                messages[messages.length - 1]?.role === 'user' && (
                  <div className="flex gap-3 text-sm items-center">
                    <OpsCloudLogo
                      variant="inline"
                      size={36}
                      showText={false}
                      isThinking
                      reducedMotion={reducedMotion}
                    />
                    <span
                      className="text-xs"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      OPSai is thinking...
                    </span>
                  </div>
                )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          <div className="px-4 sm:px-8 pb-4 pt-2 w-full max-w-5xl mx-auto z-10 shrink-0">
            {renderComposer(false)}
          </div>
        </>
      )}
    </main>
  );
}
