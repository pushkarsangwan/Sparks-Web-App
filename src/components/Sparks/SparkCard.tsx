"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Heart,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
} from "lucide-react";
import { Spark } from "@/types/index";
import { CATEGORIES } from "@/lib/constants";
import { getHoverZoomSetting } from "@/lib/settings";
import { Avatar } from "@/components/UI/Avatar";

interface SparkCardProps {
  spark: Spark;
  currentEntryNumber: string;
  isSaved: boolean;
  onLike: (sparkId: string) => void;
  onSave: (sparkId: string) => void;
  onExpand: (spark: Spark) => void;
  onSwipeToChat: (spark: Spark) => void;
  onSendTo?: (spark: Spark) => void;
  onAuthorClick?: (entryNumber: string, name: string) => void;
  hoverFocusEnabled?: boolean;
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function SparkCard({
  spark,
  currentEntryNumber,
  isSaved,
  onLike,
  onSave,
  onExpand,
  onSwipeToChat,
  onSendTo,
  onAuthorClick,
  hoverFocusEnabled,
}: SparkCardProps) {
  const isLiked = spark.likes.includes(currentEntryNumber);
  const categoryObj = CATEGORIES.find((c) => c.name === spark.category);
  const [dragX, setDragX] = useState(0);
  const [heartFlash, setHeartFlash] = useState(false);
  const [isHoverFocused, setIsHoverFocused] = useState(false);
  const [settingEnabled, setSettingEnabled] = useState(true);

  const dragStartX = useRef<number | null>(null);
  const didDrag = useRef(false);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSettingEnabled(getHoverZoomSetting());
    const syncSetting = () => setSettingEnabled(getHoverZoomSetting());
    window.addEventListener("sparks:settings-updated", syncSetting);
    return () => {
      window.removeEventListener("sparks:settings-updated", syncSetting);
    };
  }, []);

  useEffect(() => {
    if (!isHoverFocused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsHoverFocused(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isHoverFocused]);

  const handleMouseEnter = () => {
    const enabled = hoverFocusEnabled !== undefined ? hoverFocusEnabled : settingEnabled;
    if (!enabled) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      setIsHoverFocused(true);
    }, 2000);
  };

  useEffect(() => {
    if (hoverFocusEnabled === false) {
      if (hoverTimer.current) {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
      }
      setIsHoverFocused(false);
    }
  }, [hoverFocusEnabled]);

  const handleMouseLeave = () => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    setIsHoverFocused(false);
    if (dragStartX.current !== null) endDrag();
  };

  useEffect(() => {
    return () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    };
  }, []);

  const handleCardClick = () => {
    if (isHoverFocused) {
      setIsHoverFocused(false);
      return;
    }
    if (didDrag.current || Math.abs(dragX) > 10) {
      didDrag.current = false;
      return;
    }
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
      if (!isLiked) onLike(spark.id);
      setHeartFlash(true);
      setTimeout(() => setHeartFlash(false), 600);
    } else {
      clickTimer.current = setTimeout(() => {
        clickTimer.current = null;
        onExpand(spark);
      }, 220);
    }
  };

  const startDrag = (clientX: number) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    dragStartX.current = clientX;
    didDrag.current = false;
  };

  const moveDrag = (clientX: number) => {
    if (dragStartX.current === null) return;
    const delta = clientX - dragStartX.current;
    if (Math.abs(delta) > 8) didDrag.current = true;
    if (delta > 0) {
      setDragX(Math.min(delta, 104));
    } else {
      setDragX(Math.max(delta, -80));
    }
  };

  const endDrag = () => {
    if (dragX > 64) {
      onSwipeToChat(spark);
    } else if (dragX < -52) {
      onSave(spark.id);
    }
    setDragX(0);
    dragStartX.current = null;
  };

  const isOwnSpark = spark.authorEntryNumber === currentEntryNumber;

  return (
    <>
      {/* Background blur backdrop when hover focus triggers after 2 seconds */}
      {isHoverFocused && (
        <div
          role="button"
          tabIndex={-1}
          aria-label="Close hover focus view"
          onClick={() => setIsHoverFocused(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-md transition-all duration-300 animate-fadeIn"
        />
      )}

      <div
        className={`relative rounded-[var(--radius-md)] transition-all duration-300 ${
          isHoverFocused ? "z-50 scale-110 sm:scale-125 md:scale-150 shadow-2xl ring-2 ring-[var(--spark-gold)]" : ""
        }`}
      >
        {/* Swipe Reveal Background */}
        {dragX !== 0 && (
          <div
            aria-hidden="true"
            className={`absolute inset-0 flex items-center px-5 text-xs font-semibold rounded-[var(--radius-md)] ${
              dragX > 0
                ? "justify-start bg-[var(--accent-secondary)]/15 text-[var(--accent-secondary)]"
                : "justify-end bg-[var(--spark-gold)]/15 text-[var(--spark-text)]"
            }`}
          >
            {dragX > 0 ? "Release to Chat with Author →" : "← Release to Save"}
          </div>
        )}

        <article
          onClick={handleCardClick}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onTouchStart={(e) => startDrag(e.touches[0].clientX)}
          onTouchMove={(e) => moveDrag(e.touches[0].clientX)}
          onTouchEnd={endDrag}
          onMouseDown={(e) => {
            if (e.button === 0) startDrag(e.clientX);
          }}
          onMouseMove={(e) => {
            if (dragStartX.current !== null) moveDrag(e.clientX);
          }}
          onMouseUp={endDrag}
          style={{
            transform: dragX ? `translateX(${dragX}px)` : undefined,
          }}
          className="group relative rounded-[var(--radius-md)] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--border-hover)] p-5 transition-all duration-200 cursor-pointer select-none"
        >
          {heartFlash && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
            >
              <Heart className="w-14 h-14 text-[var(--accent)] fill-[var(--accent)] animate-ping" />
            </div>
          )}

          {/* Top metadata row */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isHoverFocused) setIsHoverFocused(false);
                onAuthorClick?.(spark.authorEntryNumber, spark.authorName);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 cursor-pointer"
            >
              <Avatar name={spark.authorName} size="sm" online />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--fg)] truncate font-[family-name:var(--font-space-grotesk)]">
                  {spark.authorName}
                </p>
                <p className="text-xs text-[var(--fg-muted)] font-mono truncate">
                  {spark.authorEntryNumber} · {formatRelativeTime(spark.createdAt)}
                </p>
              </div>
            </button>

            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border shrink-0"
              style={{
                borderColor: `${categoryObj?.color || "#F5BA42"}45`,
                backgroundColor: `${categoryObj?.color || "#F5BA42"}18`,
                color: categoryObj?.color || "var(--spark-text)",
              }}
            >
              <Sparkles className="w-3 h-3" />
              {spark.category}
            </span>
          </div>

          {/* Spark Title & Body preview */}
          <h2 className="font-[family-name:var(--font-space-grotesk)] text-lg font-semibold text-[var(--fg)] leading-snug mb-2 group-hover:text-[var(--spark-text)] transition-colors">
            {spark.title}
          </h2>
          <p className="text-sm text-[var(--fg-secondary)] leading-relaxed line-clamp-3 mb-4">
            {spark.body}
          </p>

          {/* Bottom Action Bar */}
          <div
            className="flex items-center justify-between pt-3 border-t border-[var(--border)]/70"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  if (isHoverFocused) setIsHoverFocused(false);
                  onLike(spark.id);
                }}
                aria-label={isLiked ? "Unlike spark" : "Like spark"}
                className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isLiked
                    ? "text-[var(--accent)]"
                    : "text-[var(--fg-secondary)] hover:text-[var(--accent)]"
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${isLiked ? "fill-[var(--accent)]" : ""}`}
                />
                <span>{spark.likes.length}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isHoverFocused) setIsHoverFocused(false);
                  onExpand(spark);
                }}
                aria-label="Comments and details"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fg-secondary)] hover:text-[var(--fg)] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{spark.commentsCount}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isHoverFocused) setIsHoverFocused(false);
                  onSave(spark.id);
                }}
                aria-label={isSaved ? "Remove bookmark" : "Save spark"}
                className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isSaved
                    ? "text-[var(--spark-text)]"
                    : "text-[var(--fg-secondary)] hover:text-[var(--spark-text)]"
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    isSaved ? "fill-[var(--spark-gold)]" : ""
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {!isOwnSpark && (
                <button
                  type="button"
                  onClick={() => {
                    if (isHoverFocused) setIsHoverFocused(false);
                    onSwipeToChat(spark);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--accent-secondary)]/15 text-[var(--accent-secondary)] border border-[var(--accent-secondary)]/30 hover:bg-[var(--accent-secondary)]/25 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Chat</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isHoverFocused) setIsHoverFocused(false);
                  if (onSendTo) onSendTo(spark);
                  else onExpand(spark);
                }}
                title="Send Spark to chat contact"
                aria-label="Send Spark to chat contact"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send to</span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
