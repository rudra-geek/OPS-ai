import { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Search,
  MessageSquare,
  Trash2,
  Settings,
  Sun,
  Moon,
  PanelLeftClose,
  MoreHorizontal,
  Pin,
  PinOff,
  Pencil,
  Check,
  X,
  ChevronUp,
  Keyboard,
} from 'lucide-react';
import OpsCloudLogo from './OpsCloudLogo';
import type { Chat, Theme } from '../types';

interface LeftSidebarProps {
  isCollapsed: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
  chats: Chat[];
  activeChatId: string;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onDeleteChat: (chatId: string) => void;
  onRenameChat: (chatId: string, newTitle: string) => void;
  onTogglePinChat: (chatId: string) => void;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenSettings: (tab?: 'general' | 'models' | 'personalization' | 'shortcuts' | 'account') => void;
  reducedMotion: boolean;
  userName: string;
  userEmail: string;
  userPlan: string;
}

export default function LeftSidebar({
  isCollapsed,
  isMobileOpen,
  onCloseMobile,
  onToggleCollapse,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onRenameChat,
  onTogglePinChat,
  theme,
  onToggleTheme,
  onOpenSettings,
  reducedMotion,
  userName,
  userEmail,
  userPlan,
}: LeftSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [menuChatId, setMenuChatId] = useState<string | null>(null);
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuChatId(null);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredChats = chats.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const [now] = useState(() => Date.now());
  const oneDay = 24 * 60 * 60 * 1000;
  const twoDays = 48 * 60 * 60 * 1000;
  const sevenDays = 7 * oneDay;

  const pinnedChats = filteredChats.filter((c) => c.isPinned);
  const unpinned = filteredChats.filter((c) => !c.isPinned);

  const todayChats = unpinned.filter((c) => now - c.createdAt < oneDay);
  const yesterdayChats = unpinned.filter(
    (c) => now - c.createdAt >= oneDay && now - c.createdAt < twoDays
  );
  const previous7DaysChats = unpinned.filter(
    (c) => now - c.createdAt >= twoDays && now - c.createdAt <= sevenDays
  );
  const olderChats = unpinned.filter((c) => now - c.createdAt > sevenDays);

  const startRename = (chat: Chat) => {
    setRenamingChatId(chat.id);
    setRenameValue(chat.title);
    setMenuChatId(null);
  };

  const commitRename = (chatId: string) => {
    const trimmed = renameValue.trim();
    if (trimmed) {
      onRenameChat(chatId, trimmed);
    }
    setRenamingChatId(null);
  };

  const renderChatGroup = (title: string, groupChats: Chat[]) => {
    if (groupChats.length === 0) return null;
    return (
      <div className="flex flex-col gap-0.5">
        <span
          className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          {title}
        </span>
        {groupChats.map((chat) => {
          const isActive = chat.id === activeChatId;
          const isRenaming = renamingChatId === chat.id;
          const isMenuOpen = menuChatId === chat.id;

          return (
            <div
              key={chat.id}
              onClick={() => {
                if (!isRenaming) {
                  onSelectChat(chat.id);
                  onCloseMobile();
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenuChatId(isMenuOpen ? null : chat.id);
              }}
              className="group relative flex items-center justify-between px-2.5 py-2 rounded-lg transition cursor-pointer text-xs"
              style={{
                backgroundColor: isActive ? 'var(--active-bg)' : 'transparent',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {isRenaming ? (
                <div
                  className="flex items-center gap-1 w-full"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(chat.id);
                      if (e.key === 'Escape') setRenamingChatId(null);
                    }}
                    className="flex-1 min-w-0 px-2 py-0.5 rounded text-xs outline-none border"
                    style={{
                      backgroundColor: 'var(--bg-main)',
                      color: 'var(--text-primary)',
                      borderColor: 'var(--border-color)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => commitRename(chat.id)}
                    className="p-1 rounded hover:opacity-80 cursor-pointer"
                    title="Save name"
                  >
                    <Check size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingChatId(null)}
                    className="p-1 rounded hover:opacity-80 cursor-pointer"
                    title="Cancel"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 min-w-0 pr-1">
                    {chat.isPinned ? (
                      <Pin size={12} className="shrink-0 opacity-75" />
                    ) : (
                      <MessageSquare size={12} className="shrink-0 opacity-55" />
                    )}
                    <span className="truncate">{chat.title}</span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuChatId(isMenuOpen ? null : chat.id);
                    }}
                    title="Conversation options"
                    className={`p-1 rounded transition cursor-pointer hover:opacity-100 ${
                      isMenuOpen
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <MoreHorizontal size={13} />
                  </button>
                </>
              )}

              {/* Context Menu */}
              {isMenuOpen && (
                <div
                  ref={menuRef}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-1 top-9 z-40 w-36 rounded-xl p-1 shadow-2xl border flex flex-col gap-0.5 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => startRename(chat)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer hover:bg-white/10"
                  >
                    <Pencil size={12} />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onTogglePinChat(chat.id);
                      setMenuChatId(null);
                    }}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer hover:bg-white/10"
                  >
                    {chat.isPinned ? <PinOff size={12} /> : <Pin size={12} />}
                    <span>{chat.isPinned ? 'Unpin' : 'Pin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteChat(chat.id);
                      setMenuChatId(null);
                    }}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 size={12} />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const initials = userName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const sidebarContent = (
    <aside
      className="w-[260px] shrink-0 h-[100dvh] flex flex-col justify-between select-none overflow-hidden border-r"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--border-color)',
      }}
    >
      {/* ── TOP: BRANDING, NEW CHAT, SEARCH ── */}
      <div className="p-3 flex flex-col gap-2.5 shrink-0">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <OpsCloudLogo
              variant="badge"
              size={34}
              showText={false}
              reducedMotion={reducedMotion}
            />
            <span
              className="text-sm font-semibold tracking-[0.04em]"
              style={{
                color: 'var(--text-primary)',
                fontFamily: "'Space Grotesk', 'Plus Jakarta Sans', sans-serif",
              }}
            >
              OPSai
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onToggleCollapse();
              onCloseMobile();
            }}
            title="Collapse sidebar"
            className="p-1.5 rounded-lg transition cursor-pointer hover:opacity-80"
            style={{ color: 'var(--text-secondary)' }}
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        {/* New Chat Button */}
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center justify-between w-full py-2 px-3 rounded-xl text-xs font-medium transition cursor-pointer border hover:opacity-90"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="flex items-center gap-2">
            <Plus size={14} />
            <span>New Chat</span>
          </span>
          <span
            className="text-[10px] font-mono px-1.5 py-0.5 rounded"
            style={{
              backgroundColor: 'var(--hover-bg)',
              color: 'var(--text-secondary)',
            }}
          >
            Ctrl+N
          </span>
        </button>

        {/* Search Conversations */}
        <div className="relative flex items-center">
          <Search
            size={12}
            className="absolute left-3 pointer-events-none"
            style={{ color: 'var(--text-secondary)' }}
          />
          <input
            type="text"
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-7 py-2 rounded-xl text-xs outline-none transition border"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 p-0.5 rounded hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* ── MIDDLE: CONVERSATION HISTORY ── */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 text-xs">
        {renderChatGroup('Pinned', pinnedChats)}
        {renderChatGroup('Today', todayChats)}
        {renderChatGroup('Yesterday', yesterdayChats)}
        {renderChatGroup('Previous 7 Days', previous7DaysChats)}
        {renderChatGroup('Older', olderChats)}

        {filteredChats.length === 0 && (
          <div
            className="text-center py-8 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            No conversations found
          </div>
        )}
      </div>

      {/* ── BOTTOM: SETTINGS, USER PROFILE ── */}
      <div
        className="p-3 flex flex-col gap-2 text-xs shrink-0 border-t"
        style={{ borderColor: 'var(--border-color)' }}
      >
        {/* Settings & Theme Row */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onOpenSettings('general')}
            className="flex items-center gap-1.5 py-1.5 px-2 rounded-lg transition cursor-pointer hover:opacity-85"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Settings size={13} />
            <span className="text-xs">Settings</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium transition cursor-pointer border"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            {theme === 'dark' ? (
              <>
                <Moon size={11} />
                <span>Dark</span>
              </>
            ) : (
              <>
                <Sun size={11} />
                <span>Light</span>
              </>
            )}
          </button>
        </div>

        {/* User Profile & Account Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileMenuOpen(!profileMenuOpen)}
            className="w-full flex items-center justify-between p-2 rounded-xl transition cursor-pointer border"
            style={{
              backgroundColor: profileMenuOpen ? 'var(--active-bg)' : 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0"
                style={{
                  backgroundColor: 'var(--active-bg)',
                  color: 'var(--text-primary)',
                }}
              >
                {initials || 'OP'}
              </div>
              <div className="flex flex-col text-left min-w-0">
                <span
                  className="text-xs font-medium truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {userName}
                </span>
                <span
                  className="text-[10px] truncate"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {userPlan}
                </span>
              </div>
            </div>
            <ChevronUp
              size={14}
              className={`transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`}
              style={{ color: 'var(--text-secondary)' }}
            />
          </button>

          {profileMenuOpen && (
            <div
              className="absolute bottom-13 left-0 right-0 z-40 rounded-xl p-1.5 shadow-2xl border flex flex-col gap-0.5 text-xs"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              <div
                className="px-2.5 py-1.5 text-[10px] truncate border-b mb-0.5"
                style={{
                  color: 'var(--text-secondary)',
                  borderColor: 'var(--border-color)',
                }}
              >
                {userEmail}
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onOpenSettings('account');
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer hover:bg-white/10"
              >
                <Settings size={12} />
                <span>Account Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onOpenSettings('shortcuts');
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer hover:bg-white/10"
              >
                <Keyboard size={12} />
                <span>Keyboard Shortcuts</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleTheme();
                  setProfileMenuOpen(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer hover:bg-white/10"
              >
                {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
                <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'} Theme</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      {!isCollapsed && (
        <div className="hidden md:block shrink-0">{sidebarContent}</div>
      )}

      {/* Mobile Drawer Sidebar */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
