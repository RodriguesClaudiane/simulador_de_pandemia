import { RefObject, useCallback, useEffect, useRef } from 'react';
import { Keyboard, TextInput, type ScrollViewInstance } from 'react-native';

type Rect = { y: number; height: number };

function measure(node: { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void }) {
  return new Promise<Rect>(resolve => node.measureInWindow((_x, y, _w, height) => resolve({ y, height })));
}

/**
 * Mantém o campo em foco visível acima do teclado dentro de um ScrollView.
 * Deve ser usado junto de um KeyboardAvoidingView (que encolhe a área visível);
 * este hook só rola o conteúdo até o campo quando ele ficou escondido.
 * Retorna um handler para o onFocus dos campos (troca de campo com o teclado já aberto).
 */
export function useScrollToFocusedInput(scrollRef: RefObject<ScrollViewInstance | null>, margin = 24) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const scrollToFocused = useCallback(() => {
    clearTimeout(timer.current);
    // Espera o KeyboardAvoidingView refazer o layout antes de medir.
    timer.current = setTimeout(async () => {
      const scroll = scrollRef.current;
      const input = TextInput.State.currentlyFocusedInput();
      const content = scroll?.getInnerViewRef();
      if (!scroll || !input || !content) return;
      const [viewport, inner, field] = await Promise.all([
        measure(scroll),
        measure(content),
        measure(input),
      ]);
      const offset = viewport.y - inner.y;
      const overflowBottom = field.y + field.height + margin - (viewport.y + viewport.height);
      const overflowTop = viewport.y + margin - field.y;
      if (overflowBottom > 0) scroll.scrollTo({ y: offset + overflowBottom, animated: true });
      else if (overflowTop > 0) scroll.scrollTo({ y: Math.max(0, offset - overflowTop), animated: true });
    }, 120);
  }, [scrollRef, margin]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', scrollToFocused);
    return () => { sub.remove(); clearTimeout(timer.current); };
  }, [scrollToFocused]);

  return useCallback(() => { if (Keyboard.isVisible()) scrollToFocused(); }, [scrollToFocused]);
}
