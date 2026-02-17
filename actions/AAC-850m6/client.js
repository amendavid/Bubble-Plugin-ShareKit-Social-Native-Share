function(properties, context) {
  return (async () => {
    const channelRaw = (properties.channel || "native_or_fallback").toLowerCase().trim();
    const channel = (channelRaw === "native_or_fallback") ? "auto" : channelRaw;

    const title = (properties.title || "").toString();
    const text = (properties.text || "").toString();
    const url = (properties.url || "").toString();
    const imageUrl = (properties.image_url || "").toString(); // expects a URL
    const filename = (properties.filename || "share-image").toString();
    const openInNewTab = !!properties.open_in_new_tab;
    const forceFallback = !!properties.force_fallback;

    // New: toast language (fr/en/es)
    const toastLangRaw = (properties.toast_lang || "auto").toString().toLowerCase().trim();

    // Optional (safe even if fields are not created yet)
    const showClipboardToast = (properties.show_clipboard_toast === undefined) ? true : !!properties.show_clipboard_toast;
    const customToastText = (properties.clipboard_toast_text || "").toString();

    const encode = (s) => encodeURIComponent((s || "").toString());

    const detectLang = () => {
      if (toastLangRaw && toastLangRaw !== "auto") return toastLangRaw;
      try {
        const nav = (navigator.language || "en").toLowerCase();
        if (nav.startsWith("fr")) return "fr";
        if (nav.startsWith("es")) return "es";
        return "en";
      } catch (e) {
        return "en";
      }
    };

    const getToastMessage = () => {
      if (customToastText) return customToastText;

      const lang = detectLang();
      if (lang === "fr") return "Copié dans le presse-papiers.";
      if (lang === "es") return "Copiado al portapapeles.";
      return "Copied to clipboard.";
    };

    const showToast = (message) => {
      try {
        if (!showClipboardToast) return;

        const id = "siopay-share-toast";
        const existing = document.getElementById(id);
        if (existing) existing.remove();

        const toast = document.createElement("div");
        toast.id = id;
        toast.textContent = message;

        toast.style.position = "fixed";
        toast.style.left = "50%";
        toast.style.bottom = "24px";
        toast.style.transform = "translateX(-50%)";
        toast.style.zIndex = "2147483647";
        toast.style.maxWidth = "92vw";
        toast.style.padding = "10px 14px";
        toast.style.borderRadius = "12px";
        toast.style.fontSize = "13px";
        toast.style.lineHeight = "1.2";
        toast.style.background = "rgba(20, 20, 20, 0.92)";
        toast.style.color = "#fff";
        toast.style.boxShadow = "0 10px 25px rgba(0,0,0,0.25)";
        toast.style.opacity = "0";
        toast.style.transition = "opacity 120ms ease, transform 120ms ease";
        toast.style.pointerEvents = "none";

        document.body.appendChild(toast);

        setTimeout(() => {
          toast.style.opacity = "1";
          toast.style.transform = "translateX(-50%) translateY(-2px)";
        }, 10);

        setTimeout(() => {
          toast.style.opacity = "0";
          toast.style.transform = "translateX(-50%) translateY(4px)";
          setTimeout(() => {
            if (toast && toast.parentNode) toast.parentNode.removeChild(toast);
          }, 200);
        }, 2000);
      } catch (e) {
        // silent
      }
    };

    const buildMessage = () => {
      if (text && url) return text + "\n" + url;
      if (text) return text;
      if (url) return url;
      return "";
    };

    const openUrl = (shareUrl) => {
      try {
        if (!shareUrl) return false;
        if (openInNewTab) window.open(shareUrl, "_blank", "noopener,noreferrer");
        else window.location.href = shareUrl;
        return true;
      } catch (e) {
        return false;
      }
    };

    const tryClipboard = async (value, shouldToast) => {
      try {
        if (!value) return false;

        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(value);
          if (shouldToast) showToast(getToastMessage());
          return true;
        }

        const ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "absolute";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);

        if (ok && shouldToast) showToast(getToastMessage());
        return !!ok;
      } catch (e) {
        return false;
      }
    };

    const fetchAsFile = async (imgUrl) => {
      const res = await fetch(imgUrl, { mode: "cors" });
      if (!res.ok) throw new Error("Image fetch failed");

      const blob = await res.blob();
      const mime = blob.type || "application/octet-stream";

      const ext =
        mime.indexOf("png") >= 0 ? "png" :
        mime.indexOf("jpeg") >= 0 ? "jpg" :
        mime.indexOf("webp") >= 0 ? "webp" :
        mime.indexOf("gif") >= 0 ? "gif" :
        "bin";

      const safeName = (filename.indexOf(".") >= 0) ? filename : (filename + "." + ext);
      return new File([blob], safeName, { type: mime });
    };

    const tryWebShare = async () => {
      if (forceFallback) return { ok: false, reason: "forced_fallback" };
      if (!navigator.share) return { ok: false, reason: "no_navigator_share" };

      const payload = {};
      if (title) payload.title = title;
      if (text) payload.text = text;
      if (url) payload.url = url;

      if (imageUrl) {
        try {
          const file = await fetchAsFile(imageUrl);

          if (navigator.canShare && !navigator.canShare({ files: [file] })) {
            await navigator.share(payload);
            return { ok: true, usedFiles: false };
          }

          payload.files = [file];
          await navigator.share(payload);
          return { ok: true, usedFiles: true };
        } catch (e) {
          await navigator.share(payload);
          return { ok: true, usedFiles: false };
        }
      }

      await navigator.share(payload);
      return { ok: true, usedFiles: false };
    };

    const buildIntentUrl = () => {
      const msg = buildMessage();
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

      switch (channel) {
        case "whatsapp":
          return "https://wa.me/?text=" + encode(msg);

        case "telegram":
          if (url) return "https://t.me/share/url?url=" + encode(url) + "&text=" + encode(text);
          return "https://t.me/share/url?url=&text=" + encode(msg);

        case "x":
        case "twitter":
          if (url) return "https://twitter.com/intent/tweet?text=" + encode(text) + "&url=" + encode(url);
          return "https://twitter.com/intent/tweet?text=" + encode(msg);

        case "facebook":
          if (!url) return "";
          return "https://www.facebook.com/sharer/sharer.php?u=" + encode(url);

        case "linkedin":
          if (!url) return "";
          return "https://www.linkedin.com/sharing/share-offsite/?url=" + encode(url);

        case "messenger":
          if (!url) return "";
          if (isMobile) return "fb-messenger://share/?link=" + encode(url);
          return "https://www.facebook.com/sharer/sharer.php?u=" + encode(url);

        case "email": {
          const subject = title || "Shared content";
          const body = buildMessage();
          return "mailto:?subject=" + encode(subject) + "&body=" + encode(body);
        }

        case "sms": {
          const body = buildMessage();
          return "sms:?&body=" + encode(body);
        }

        default:
          return "";
      }
    };

    try {
      // 1) Native first (auto/system)
      if (channel === "auto" || channel === "system") {
        const ws = await tryWebShare();
        if (ws.ok) {
          return { success: true, method: "web_share", share_url: "", error: "" };
        }
        if (channel === "system") {
          return { success: false, method: "unsupported", share_url: "", error: "Native share not supported (" + ws.reason + ")." };
        }
      }

      // 2) Explicit copy => copy + toast
      if (channel === "copy") {
        const copied = await tryClipboard(buildMessage(), true);
        return { success: copied, method: "clipboard", share_url: "", error: copied ? "" : "Clipboard is not available." };
      }

      // 3) Channel intent URL
      const shareUrl = buildIntentUrl();

      // Missing share URL => fallback to clipboard + toast
      if (!shareUrl) {
        const copied = await tryClipboard(buildMessage(), true);
        if (copied) return { success: true, method: "clipboard", share_url: "", error: "" };
        return { success: false, method: "unsupported", share_url: "", error: "Could not build a share URL (missing required URL for this channel)." };
      }

      const opened = openUrl(shareUrl);

      // If opening fails => clipboard + toast
      if (!opened) {
        const copied = await tryClipboard(buildMessage(), true);
        if (copied) return { success: true, method: "clipboard", share_url: "", error: "" };
        return { success: false, method: "intent_url", share_url: shareUrl, error: "Could not open share URL." };
      }

      return { success: true, method: "intent_url", share_url: shareUrl, error: "" };

    } catch (e) {
      return { success: false, method: "unsupported", share_url: "", error: (e && e.message) ? e.message : "Unknown error" };
    }
  })();
}
