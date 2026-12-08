import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Minus, Send, Terminal, X } from 'lucide-react';
import { streamAIResponse } from '../services/aiService';
import type { AppSettings, Attachment, Message } from '../types';

declare global {
  interface Window {
    opsaiDesktop?: {
      isElectron: boolean;
      launchPet: () => Promise<{ ok: boolean }>;
      closePet: () => Promise<{ ok: boolean }>;
      resizePet?: (width: number, height: number) => Promise<{ ok: boolean }>;
      captureScreen: () => Promise<{
        ok: boolean;
        name?: string;
        dataUrl?: string;
        error?: string;
      }>;
      runCommand: (command: string) => Promise<{
        ok: boolean;
        exitCode?: number;
        output: string;
      }>;
    };
  }
}

interface DesktopPetProps {
  settings: AppSettings;
  selectedModel: string;
  standaloneWindow?: boolean;
  onClose: () => void;
}

export default function DesktopPet({
  settings,
  selectedModel,
  standaloneWindow = false,
  onClose,
}: DesktopPetProps) {
  const [isObserving, setIsObserving] = useState(false);
  const [lastScreenUrl, setLastScreenUrl] = useState<string | null>(null);
  const [command, setCommand] = useState('');
  const [reply, setReply] = useState<string>(
    'Ready! Click the Eye to observe your screen, or type a command.'
  );
  const [isBusy, setIsBusy] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  // Drag position for in-browser floating mode
  const [pos, setPos] = useState({ x: 24, y: 24 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return () => {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const captureBrowserFrame = (): string | null => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1280, video.videoWidth);
    canvas.height = Math.round((canvas.width / video.videoWidth) * video.videoHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  };

  useEffect(() => {
    if (!isObserving) return;
    const timer = window.setInterval(async () => {
      if (window.opsaiDesktop?.captureScreen) {
        const snap = await window.opsaiDesktop.captureScreen();
        if (snap.ok && snap.dataUrl) {
          setLastScreenUrl(snap.dataUrl);
        }
      } else {
        const frame = captureBrowserFrame();
        if (frame) {
          setLastScreenUrl(frame);
        }
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isObserving]);

  const toggleExpand = (next?: boolean) => {
    const target = next ?? !isExpanded;
    setIsExpanded(target);
    if (standaloneWindow) {
      if (window.opsaiDesktop?.resizePet) {
        void window.opsaiDesktop.resizePet(target ? 320 : 100, target ? 300 : 100);
      } else {
        try {
          window.resizeTo(target ? 340 : 220, target ? 330 : 120);
        } catch {
          // ignore if browser restricts resizeTo
        }
      }
    }
  };

  const toggleObserve = async () => {
    if (isObserving) {
      setIsObserving(false);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      return;
    }

    if (window.opsaiDesktop?.captureScreen) {
      const snap = await window.opsaiDesktop.captureScreen();
      if (snap.ok && snap.dataUrl) {
        setLastScreenUrl(snap.dataUrl);
        setIsObserving(true);
        setReply(`Observing "${snap.name || 'Screen'}".`);
      } else {
        setReply(`Screen capture unavailable: ${snap.error || 'unknown error'}`);
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 2 },
        audio: false,
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setIsObserving(false);
        mediaStreamRef.current = null;
      });
      setIsObserving(true);
      setReply('Observing your screen! Send any command.');
    } catch {
      setReply('Screen share permission was cancelled.');
    }
  };

  const handleRunCommand = async () => {
    const text = command.trim();
    if (!text || isBusy) return;
    setCommand('');
    setIsBusy(true);

    try {
      if (text.startsWith('!')) {
        const shellCmd = text.slice(1).trim();
        if (!window.opsaiDesktop?.runCommand) {
          setReply('Shell execution (!cmd) requires Electron desktop mode.');
          return;
        }
        setReply(`Running: ${shellCmd}...`);
        const res = await window.opsaiDesktop.runCommand(shellCmd);
        setReply(res.output || (res.ok ? 'Done.' : 'Command failed.'));
        return;
      }

      let screenSnapshot = lastScreenUrl;
      if (isObserving) {
        if (window.opsaiDesktop?.captureScreen) {
          const snap = await window.opsaiDesktop.captureScreen();
          if (snap.ok && snap.dataUrl) {
            screenSnapshot = snap.dataUrl;
            setLastScreenUrl(snap.dataUrl);
          }
        } else {
          const frame = captureBrowserFrame();
          if (frame) {
            screenSnapshot = frame;
            setLastScreenUrl(frame);
          }
        }
      }

      const attachments: Attachment[] = screenSnapshot
        ? [
            {
              id: `screen-${Date.now()}`,
              name: 'screen-observation.png',
              size: 'snapshot',
              type: 'image/png',
              dataUrl: screenSnapshot,
            },
          ]
        : [];

      const userMsg: Message = {
        id: Date.now().toString(),
        role: 'user',
        content: isObserving ? `[Observing user's screen] ${text}` : text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        attachments,
      };

      setReply('Thinking...');
      const controller = new AbortController();
      await streamAIResponse({
        messages: [userMsg],
        modelId: selectedModel,
        settings,
        webSearch: false,
        signal: controller.signal,
        onChunk: (partial) => setReply(partial),
      });
    } catch (err: unknown) {
      setReply(err instanceof Error ? err.message : 'Command failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleClose = () => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (standaloneWindow && window.opsaiDesktop?.closePet) {
      window.opsaiDesktop.closePet();
    } else {
      onClose();
    }
  };

  const onOrbPointerDown = (e: React.PointerEvent) => {
    if (standaloneWindow) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };

    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.moved = true;
      }
      setPos({
        x: Math.max(8, dragRef.current.origX - dx),
        y: Math.max(8, dragRef.current.origY - dy),
      });
    };

    const onUp = () => {
      const wasMoved = dragRef.current?.moved;
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!wasMoved) {
        toggleExpand();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className={
        standaloneWindow
          ? 'w-screen h-screen flex flex-col items-center justify-center p-2 select-none'
          : 'fixed z-50 flex flex-col items-end gap-2 select-none'
      }
      style={
        standaloneWindow
          ? ({ background: 'transparent', WebkitAppRegion: 'drag' } as React.CSSProperties)
          : { right: `${pos.x}px`, bottom: `${pos.y}px` }
      }
    >
      <video
        ref={videoRef}
        className="w-px h-px opacity-0 pointer-events-none fixed -left-[9999px]"
        muted
        playsInline
      />

      {/* Compact Command Bubble (shown only when expanded) */}
      {isExpanded && (
        <div
          className="w-[295px] rounded-2xl border shadow-2xl overflow-hidden flex flex-col gap-2 p-2.5 backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
            ...(standaloneWindow ? ({ WebkitAppRegion: 'no-drag' } as React.CSSProperties) : {}),
          }}
        >
          <div
            className="flex items-center justify-between px-1"
            style={standaloneWindow ? ({ WebkitAppRegion: 'drag' } as React.CSSProperties) : {}}
          >
            <span className="text-[11px] font-semibold">
              OPSai Pet {isObserving ? '· Watching' : ''}
            </span>
            <div
              className="flex items-center gap-1"
              style={
                standaloneWindow ? ({ WebkitAppRegion: 'no-drag' } as React.CSSProperties) : {}
              }
            >
              <button
                type="button"
                onClick={toggleObserve}
                title={isObserving ? 'Stop observing' : 'Observe screen'}
                className="p-1 rounded-full border cursor-pointer hover:opacity-85"
                style={{
                  backgroundColor: isObserving ? 'var(--text-primary)' : 'var(--hover-bg)',
                  color: isObserving ? 'var(--bg-main)' : 'var(--text-secondary)',
                  borderColor: 'var(--border-color)',
                }}
              >
                {isObserving ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              <button
                type="button"
                onClick={() => toggleExpand(false)}
                title="Minimize to orb"
                className="p-1 rounded-full border cursor-pointer hover:opacity-85"
                style={{
                  backgroundColor: 'var(--hover-bg)',
                  color: 'var(--text-secondary)',
                  borderColor: 'var(--border-color)',
                }}
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                onClick={handleClose}
                title="Close Pet"
                className="p-1 rounded-full border cursor-pointer hover:opacity-85"
                style={{
                  backgroundColor: 'var(--hover-bg)',
                  color: 'var(--text-secondary)',
                  borderColor: 'var(--border-color)',
                }}
              >
                <X size={12} />
              </button>
            </div>
          </div>

          <div
            className="rounded-xl p-2 text-[11px] leading-relaxed max-h-28 overflow-y-auto whitespace-pre-wrap border"
            style={{
              backgroundColor: 'var(--bg-main)',
              borderColor: 'var(--border-color)',
            }}
          >
            {reply}
          </div>

          <div
            className="flex items-center gap-1.5 rounded-xl px-2 py-1 border"
            style={{
              backgroundColor: 'var(--bg-main)',
              borderColor: 'var(--border-color)',
            }}
          >
            <Terminal size={12} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRunCommand();
              }}
              placeholder="Ask Pet or !cmd..."
              className="flex-1 bg-transparent outline-none text-[11px] min-w-0"
              style={{ color: 'var(--text-primary)' }}
            />
            <button
              type="button"
              onClick={handleRunCommand}
              disabled={!command.trim() || isBusy}
              title="Send"
              className="w-6 h-6 rounded-full flex items-center justify-center disabled:opacity-30 cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-main)',
              }}
            >
              <Send size={11} />
            </button>
          </div>
        </div>
      )}

      {/* Tiny Floating Pet Orb */}
      <button
        type="button"
        onPointerDown={onOrbPointerDown}
        onClick={standaloneWindow ? () => toggleExpand() : undefined}
        title={isExpanded ? 'Collapse OPSai Pet' : 'Open OPSai Pet'}
        className="w-14 h-14 rounded-full flex items-center justify-center border shadow-2xl relative cursor-pointer transition-transform hover:scale-105 active:scale-95"
        style={{
          backgroundColor: 'var(--text-primary)',
          color: 'var(--bg-main)',
          borderColor: 'var(--border-color)',
          ...(standaloneWindow ? ({ WebkitAppRegion: 'no-drag' } as React.CSSProperties) : {}),
        }}
      >
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-3 rounded-full bg-current animate-pulse" />
          <span className="w-2 h-3 rounded-full bg-current animate-pulse" />
        </span>
        {isObserving && (
          <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-black" />
        )}
      </button>
    </div>
  );
}
