import { useCallback, useEffect, useState } from "react";

/** Full screen, also when Esc or Windows ends it. */
export function useFullScreen() {
  const [fullscreen, setFullscreen] = useState(false);
  const toggleFullScreen = useCallback(
    (on?: boolean) => {
      const want = on ?? !fullscreen;
      setFullscreen(want);
      window.papyrus.setFullScreen(want).catch(() => {});
    },
    [fullscreen],
  );
  useEffect(() => window.papyrus.onFullScreen((on) => setFullscreen(on)), []);

  return { fullscreen, toggleFullScreen };
}
