import { useEffect, useRef } from "react";
import { Copy, Globe, MessageCircle, Music2, Send, Share2, X } from "lucide-react";

const channelCards = [
  {
    id: "copy",
    label: "Copy Link",
    detail: "Copy the canonical TALY battle URL.",
    icon: Copy,
  },
  {
    id: "x",
    label: "Share to X",
    detail: "Post the battle link to X.",
    icon: Send,
  },
  {
    id: "tiktok",
    label: "TikTok",
    detail: "Use the mobile share sheet or copy the URL.",
    icon: Music2,
  },
  {
    id: "facebook",
    label: "Share to Facebook",
    detail: "Open Facebook sharing for this battle.",
    icon: Globe,
  },
  {
    id: "whatsapp",
    label: "Share to WhatsApp",
    detail: "Send the battle link in WhatsApp.",
    icon: MessageCircle,
  },
];

export default function VideoShareModal({
  open,
  payload,
  busy = false,
  onClose,
  onCopyLink,
  onSelectChannel,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!open || !payload) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.requestAnimationFrame(() => {
      dialogRef.current?.focus?.({ preventScroll: true });
    });

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, open, payload]);

  if (!open || !payload) {
    return null;
  }

  return (
    <div
      className="taly-share-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="taly-share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="taly-share-modal-title"
        tabIndex={-1}
      >
        <div className="taly-share-modal-head">
          <div>
            <p className="mini-section-label">Share</p>
            <h2 id="taly-share-modal-title">
              {payload.variant === "challenge" ? "Challenge a friend" : "Share this battle"}
            </h2>
            <p>{payload.previewTitle}</p>
          </div>
          <button
            type="button"
            className="taly-share-modal-close"
            onClick={onClose}
            aria-label="Close share modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="taly-share-preview-card">
          {payload.previewImageUrl ? (
            <img
              src={payload.previewImageUrl}
              alt={payload.previewImageAlt || payload.previewTitle || "TALY battle preview"}
              className="taly-share-preview-image"
            />
          ) : (
            <div className="taly-share-preview-icon">
              <Share2 className="h-5 w-5" />
            </div>
          )}
          <div className="taly-share-preview-copy">
            <strong>{payload.title}</strong>
            <span>{payload.previewCreator || "TALY video"}</span>
            <span>{payload.variant === "challenge" ? "Opens straight into this battle." : "Opens straight into this battle on TALY."}</span>
            <small>{payload.displayUrl || "talyvote.com"}</small>
          </div>
        </div>

        <div className="taly-share-channel-grid">
          {channelCards.map((channel) => {
            const Icon = channel.icon;

            return (
              <button
                key={channel.id}
                type="button"
                className="taly-share-channel-button"
                onClick={() => {
                  if (channel.id === "copy") {
                    onCopyLink?.();
                    return;
                  }

                  onSelectChannel?.(channel.id);
                }}
                disabled={busy}
              >
                <span className="taly-share-channel-icon">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="taly-share-channel-copy">
                  <strong>{channel.label}</strong>
                  <span>{channel.detail}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
