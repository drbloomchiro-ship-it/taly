declare module "mux-embed" {
  const mux: {
    monitor?: (video: HTMLVideoElement, options?: Record<string, unknown>) => void;
    destroyMonitor?: (video: HTMLVideoElement) => void;
    utils?: {
      now?: () => number;
    };
  };

  export default mux;
}
