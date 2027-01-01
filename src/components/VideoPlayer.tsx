import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  Captions,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';

export interface CaptionTrack {
  lang: string;
  label: string;
  src: string;
}

interface QualityLevel {
  index: number;
  label: string;
  height: number;
}

export interface VideoPlayerProps {
  videoId: string;
  src: string;
  poster?: string | null;
  title: string;
  startSeconds?: number;
  lowDataMode?: boolean;
  captions?: CaptionTrack[];
  onProgress?: (currentTime: number, duration: number) => void;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoPlayer({
  videoId,
  src,
  poster,
  title,
  startSeconds,
  lowDataMode = false,
  captions = [],
  onProgress,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1); // -1 = Auto
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const storageKey = `vidtube_pos:${videoId}`;

  // Initialize HLS.js or native HLS
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    setFatalError(null);

    const applyStartTime = () => {
      if (typeof startSeconds === 'number' && startSeconds > 0) {
        video.currentTime = startSeconds;
        return;
      }
      try {
        const saved = Number(window.localStorage.getItem(storageKey));
        if (Number.isFinite(saved) && saved > 3 && (!video.duration || saved < video.duration - 5)) {
          video.currentTime = saved;
        }
      } catch {
        // Ignore storage read errors
      }
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        capLevelToPlayerSize: true,
        startLevel: lowDataMode ? 0 : -1,
      });
      hlsRef.current = hls;

      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const parsedLevels: QualityLevel[] = data.levels
          .map((lvl, idx) => ({
            index: idx,
            height: lvl.height || 0,
            label: lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)}k`,
          }))
          .sort((a, b) => b.height - a.height);

        setLevels(parsedLevels);

        if (lowDataMode && parsedLevels.length > 0) {
          const low = parsedLevels.find((l) => l.height > 0 && l.height <= 480) ?? parsedLevels[parsedLevels.length - 1];
          hls.autoLevelCapping = low.index;
        }
        applyStartTime();
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setFatalError('Network error while loading video stream. Check your connection.');
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          setFatalError('Playback failed. Please retry.');
          hls.destroy();
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    // Native HLS (Safari / iOS)
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      const onLoaded = () => applyStartTime();
      video.addEventListener('loadedmetadata', onLoaded);
      return () => video.removeEventListener('loadedmetadata', onLoaded);
    }

    setFatalError('Your browser does not support HLS video playback.');
    return undefined;
  }, [src, storageKey, startSeconds, lowDataMode, reloadNonce]);

  // Persist resume position every 3 seconds
  useEffect(() => {
    const interval = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused || !Number.isFinite(video.currentTime)) return;
      try {
        window.localStorage.setItem(storageKey, String(Math.floor(video.currentTime)));
      } catch {
        // Ignore storage errors
      }
      if (onProgress && Number.isFinite(video.duration)) {
        onProgress(Math.floor(video.currentTime), Math.floor(video.duration));
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [storageKey, onProgress]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }, []);

  const toggleCaptions = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.textTracks.length === 0) return;
    const next = !captionsEnabled;
    for (let i = 0; i < video.textTracks.length; i++) {
      video.textTracks[i].mode = next && i === 0 ? 'showing' : 'hidden';
    }
    setCaptionsEnabled(next);
  }, [captionsEnabled]);

  const selectQuality = (levelIndex: number) => {
    setSelectedLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const selectSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  // Fullscreen state sync
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const video = videoRef.current;
      if (!video) return;

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (key === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (key === 'c') {
        e.preventDefault();
        toggleCaptions();
      } else if (key === 'j') {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (key === 'l') {
        e.preventDefault();
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(1, video.volume + 0.1);
        video.volume = nextVol;
        video.muted = false;
        setVolume(nextVol);
        setMuted(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, video.volume - 0.1);
        video.volume = nextVol;
        setVolume(nextVol);
      } else if (key >= '0' && key <= '9' && video.duration) {
        e.preventDefault();
        video.currentTime = (Number(key) / 10) * video.duration;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, toggleMute, toggleFullscreen, toggleCaptions]);

  return (
    <div
      ref={containerRef}
      className="group relative aspect-video w-full overflow-hidden rounded-2xl bg-black text-white shadow-lg"
    >
      <video
        ref={videoRef}
        poster={poster ?? undefined}
        playsInline
        aria-label={title}
        onClick={togglePlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        className="h-full w-full cursor-pointer object-contain"
      >
        {captions.map((track, i) => (
          <track
            key={track.lang}
            kind="subtitles"
            srcLang={track.lang}
            label={track.label}
            src={track.src}
            default={i === 0 && captionsEnabled}
          />
        ))}
      </video>

      {fatalError ? (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center"
        >
          <AlertCircle className="mb-3 h-10 w-10 text-red-400" aria-hidden="true" />
          <p className="max-w-md text-sm text-zinc-200">{fatalError}</p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : null}

      {/* Controls Overlay */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 pb-3 pt-8">
        {/* Seek Bar */}
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.5}
          value={currentTime}
          aria-label="Seek video"
          onChange={(e) => {
            const next = Number(e.target.value);
            setCurrentTime(next);
            if (videoRef.current) videoRef.current.currentTime = next;
          }}
          className="mb-2 h-1.5 w-full cursor-pointer accent-brand-600"
        />

        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-5 w-5" />
              ) : (
                <Volume2 className="h-5 w-5" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="Volume"
              onChange={(e) => {
                const next = Number(e.target.value);
                setVolume(next);
                setMuted(next === 0);
                if (videoRef.current) {
                  videoRef.current.volume = next;
                  videoRef.current.muted = next === 0;
                }
              }}
              className="hidden w-20 cursor-pointer accent-white sm:block"
            />

            <span className="font-mono text-xs text-zinc-200">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="relative flex items-center gap-1.5">
            {captions.length > 0 ? (
              <button
                type="button"
                onClick={toggleCaptions}
                aria-label="Toggle captions"
                aria-pressed={captionsEnabled}
                className={`rounded-lg p-1.5 hover:bg-white/15 ${
                  captionsEnabled ? 'text-brand-500' : 'text-white'
                }`}
              >
                <Captions className="h-5 w-5" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Playback settings"
              aria-expanded={showSettings}
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              <Settings className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              {isFullscreen ? (
                <Minimize className="h-5 w-5" />
              ) : (
                <Maximize className="h-5 w-5" />
              )}
            </button>

            {showSettings ? (
              <div className="absolute bottom-11 right-0 z-20 w-52 rounded-xl border border-zinc-700 bg-zinc-900/95 p-3 text-xs shadow-xl">
                <div className="mb-2">
                  <p className="mb-1 font-semibold text-zinc-400">Speed</p>
                  <div className="flex flex-wrap gap-1">
                    {SPEEDS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => selectSpeed(s)}
                        className={`rounded px-2 py-1 ${
                          speed === s ? 'bg-brand-600 text-white' : 'bg-zinc-800 hover:bg-zinc-700'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 font-semibold text-zinc-400">Quality</p>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => selectQuality(-1)}
                      className={`rounded px-2 py-1 ${
                        selectedLevel === -1
                          ? 'bg-brand-600 text-white'
                          : 'bg-zinc-800 hover:bg-zinc-700'
                      }`}
                    >
                      Auto
                    </button>
                    {levels.map((lvl) => (
                      <button
                        key={lvl.index}
                        type="button"
                        onClick={() => selectQuality(lvl.index)}
                        className={`rounded px-2 py-1 ${
                          selectedLevel === lvl.index
                            ? 'bg-brand-600 text-white'
                            : 'bg-zinc-800 hover:bg-zinc-700'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
