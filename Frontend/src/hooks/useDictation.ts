"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The Web Speech API is not part of TypeScript's DOM types.
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

type Options = {
  onFinal: (text: string) => void;
  onInterim: (text: string) => void;
  onStart: () => void;
  onStop: () => void;
};

export function useDictation(options: Options) {
  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef<Recognition | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  });

  /** discard drops any speech that has not been turned into text yet. */
  const stop = useCallback((discard = false) => {
    const recognition = recognitionRef.current;
    if (!recognition) return;

    recognitionRef.current = null;
    if (discard) {
      recognition.onresult = null;
      recognition.abort();
    } else {
      recognition.stop();
    }
    setIsDictating(false);
    optionsRef.current.onStop();
  }, []);

  const start = useCallback(() => {
    const speechWindow = window as SpeechWindow;
    const SpeechRecognition =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser. Please use Chrome or Edge.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsDictating(true);
      optionsRef.current.onStart();
    };

    recognition.onresult = (event) => {
      let finalTranscript = "";
      let interimTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += transcript + " ";
        else interimTranscript += transcript;
      }

      if (finalTranscript) optionsRef.current.onFinal(finalTranscript.trim());
      if (interimTranscript) optionsRef.current.onInterim(interimTranscript);
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error:", event.error);
      if (event.error === "not-allowed") {
        alert("Microphone permission denied. Please allow microphone access.");
      }
      stop();
    };

    // The browser ends a session after silence; restart until the user stops it.
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      try {
        recognition.start();
      } catch {
        stop();
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (error) {
      console.error("Could not start dictation:", error);
      recognitionRef.current = null;
    }
  }, [stop]);

  const toggle = useCallback(() => {
    if (recognitionRef.current) stop();
    else start();
  }, [start, stop]);

  useEffect(
    () => () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    },
    [],
  );

  return { isDictating, toggle, stop };
}
