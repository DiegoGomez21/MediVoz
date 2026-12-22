import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

/** Botón "atrás" de Android mientras algo está abierto encima de la sección (`isOpen`): responde antes que App. */
export function useHardwareBack(isOpen, onBack) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBackRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [isOpen]);
}
