import { useCallback, useState } from 'react';

export interface TwoPointConnectOptions<T> {
  isSame: (a: T, b: T) => boolean;
  isPlugged: (item: T) => boolean;
  isCompatible: (src: T, dst: T) => boolean;
  hasInventory: (item: T) => boolean;
  missingMessage: (item: T) => string;
  onConnect: (src: T, dst: T) => void;
  onDisconnect?: (item: T) => void;
  onSelect?: (item: T) => void;
}

/**
 * Shared 2-click Layer-1 connection state machine for any physical port (RJ45, Fiber LC, IEC C13).
 */
export function useTwoPointConnection<T>() {
  const [source, setSource] = useState<T | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const clear = useCallback(() => {
    setSource(null);
    setWarning(null);
  }, []);

  const handlePortClick = useCallback(
    (item: T, opts: TwoPointConnectOptions<T>) => {
      setWarning(null);
      opts.onSelect?.(item);

      if (source) {
        if (opts.isSame(source, item)) {
          setSource(null);
          return;
        }
        if (!opts.isPlugged(item) && opts.isCompatible(source, item)) {
          opts.onConnect(source, item);
          setSource(null);
          return;
        }
      }

      if (opts.isPlugged(item)) {
        opts.onDisconnect?.(item);
        setSource(null);
        return;
      }

      if (!opts.hasInventory(item)) {
        setWarning(opts.missingMessage(item));
        setSource(null);
        return;
      }

      setSource(item);
    },
    [source]
  );

  return {
    source,
    warning,
    setSource,
    setWarning,
    clear,
    handlePortClick,
  };
}
