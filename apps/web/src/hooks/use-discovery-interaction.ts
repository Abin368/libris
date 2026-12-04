'use client';

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';

const SCROLL_QUIET_MS = 450;
const POINTER_QUIET_MS = 350;

type DiscoveryInteractionContextValue = {
  /** True while the user is scrolling or engaging a discovery book card. */
  isInteracting: boolean;
  /**
   * Synchronous interaction flag for timers. Updated immediately on scroll /
   * pointer events so deferred refresh logic does not wait for a React render.
   */
  isInteractingRef: MutableRefObject<boolean>;
  beginCardInteraction: () => void;
  endCardInteraction: () => void;
};

const DiscoveryInteractionContext =
  createContext<DiscoveryInteractionContextValue | null>(null);

const fallbackInteractingRef: MutableRefObject<boolean> = { current: false };

/**
 * Tracks unsafe moments for discovery shelf rotation: active scrolling and
 * pointer engagement with book cards. Refresh callers should defer while
 * `isInteracting` / `isInteractingRef.current` is true.
 */
export function DiscoveryInteractionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [isScrolling, setIsScrolling] = useState(false);
  const [cardDepth, setCardDepth] = useState(0);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardDepthRef = useRef(0);
  const isInteractingRef = useRef(false);

  const syncInteractingFlag = useCallback((scrolling: boolean, depth: number) => {
    isInteractingRef.current = scrolling || depth > 0;
  }, []);

  useEffect(() => {
    const onScroll = () => {
      isInteractingRef.current = true;
      setIsScrolling(true);
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
      }
      scrollTimerRef.current = setTimeout(() => {
        setIsScrolling(false);
        syncInteractingFlag(false, cardDepthRef.current);
      }, SCROLL_QUIET_MS);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
      }
      if (pointerTimerRef.current) {
        clearTimeout(pointerTimerRef.current);
      }
    };
  }, [syncInteractingFlag]);

  const beginCardInteraction = useCallback(() => {
    if (pointerTimerRef.current) {
      clearTimeout(pointerTimerRef.current);
      pointerTimerRef.current = null;
    }
    cardDepthRef.current += 1;
    syncInteractingFlag(true, cardDepthRef.current);
    setCardDepth(cardDepthRef.current);
  }, [syncInteractingFlag]);

  const endCardInteraction = useCallback(() => {
    if (pointerTimerRef.current) {
      clearTimeout(pointerTimerRef.current);
    }
    pointerTimerRef.current = setTimeout(() => {
      cardDepthRef.current = Math.max(0, cardDepthRef.current - 1);
      setCardDepth(cardDepthRef.current);
      syncInteractingFlag(isScrolling, cardDepthRef.current);
      pointerTimerRef.current = null;
    }, POINTER_QUIET_MS);
  }, [isScrolling, syncInteractingFlag]);

  const value = useMemo(
    () => ({
      isInteracting: isScrolling || cardDepth > 0,
      isInteractingRef,
      beginCardInteraction,
      endCardInteraction,
    }),
    [isScrolling, cardDepth, beginCardInteraction, endCardInteraction],
  );

  return createElement(
    DiscoveryInteractionContext.Provider,
    { value },
    children,
  );
}

export function useDiscoveryInteraction(): DiscoveryInteractionContextValue {
  const context = useContext(DiscoveryInteractionContext);
  if (!context) {
    return {
      isInteracting: false,
      isInteractingRef: fallbackInteractingRef,
      beginCardInteraction: () => undefined,
      endCardInteraction: () => undefined,
    };
  }
  return context;
}
