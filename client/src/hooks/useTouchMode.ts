import { useEffect, useState } from 'react';

/** True while the player is using a touch screen. Follows the last device used. */
export function useTouchMode(): boolean {
  const [isTouch, setIsTouch] = useState(
    () => window.matchMedia('(pointer: coarse)').matches,
  );

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') setIsTouch(true);
    };
    const handleKeyDown = () => setIsTouch(false);

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return isTouch;
}
