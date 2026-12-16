import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/**
 * Indica se o teclado está aberto. Serve para desligar a margem segura inferior
 * enquanto ele aparece: o KeyboardAvoidingView já desconta o teclado e, em alguns
 * Androids, a margem inferior também inclui a altura dele, deixando um vazio na tela.
 */
export function useKeyboardVisible() {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return visible;
}
