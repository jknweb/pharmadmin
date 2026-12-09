"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/errors";

// Charge une donnée asynchrone et expose un rechargement manuel.
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const counter = useRef(0);
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });
  // Les dépendances sont des valeurs simples : leur forme texte sert de clé
  const key = JSON.stringify(deps);

  const run = useCallback(async () => {
    const id = ++counter.current;
    setLoading(true);
    try {
      const result = await loaderRef.current();
      if (id === counter.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (id === counter.current) setError(errorMessage(e));
    } finally {
      if (id === counter.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    // Chargement initial et à chaque changement des dépendances
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void run();
  }, [run]);

  return { data, error, loading, reload: run, setData };
}

// Lève l'erreur Supabase pour qu'elle soit traitée par useAsync ou un try/catch
export function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
