'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { CAMERA_OFF, Camera } from '@/lib/camera';

/** The person's camera. It starts off, and is released when they leave or the meeting ends. */
export function useCamera(inMeeting: boolean) {
  const [camera] = useState(() => new Camera());
  const state = useSyncExternalStore(camera.subscribe, camera.state, () => CAMERA_OFF);
  useEffect(() => {
    if (!inMeeting) return;
    return () => {
      camera.stop();
    };
  }, [camera, inMeeting]);
  return {
    ...state,
    toggle: () => {
      if (state.status === 'off') void camera.start();
      else camera.stop();
    },
  };
}
