export const MAX_TALY_VIDEO_DURATION_SECONDS = 60;
export const TALY_VIDEO_DURATION_LIMIT_COPY = "Videos can be up to 1 minute long.";

function revokeUrlSafe(url) {
  try {
    URL.revokeObjectURL(url);
  } catch {}
}

export function readVideoFileDuration(file) {
  return new Promise((resolve, reject) => {
    if (!(file instanceof File)) {
      resolve(0);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const probeVideo = document.createElement("video");

    const cleanup = () => {
      probeVideo.removeAttribute("src");
      revokeUrlSafe(objectUrl);
    };

    probeVideo.preload = "metadata";
    probeVideo.muted = true;
    probeVideo.playsInline = true;

    probeVideo.onloadedmetadata = () => {
      const duration = Number.isFinite(probeVideo.duration) && probeVideo.duration > 0 ? probeVideo.duration : 0;
      cleanup();
      resolve(duration);
    };

    probeVideo.onerror = () => {
      cleanup();
      reject(new Error("Video metadata could not be read."));
    };

    probeVideo.src = objectUrl;
  });
}

export async function validateTalyVideoFileDuration(file) {
  const duration = await readVideoFileDuration(file);
  return {
    duration,
    ok: duration <= MAX_TALY_VIDEO_DURATION_SECONDS,
    message: TALY_VIDEO_DURATION_LIMIT_COPY,
  };
}
