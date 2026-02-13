"use client";

import { useEffect, useRef, useState } from "react";
import * as faceapi from "face-api.js";
import styles from "./FaceCam.module.css";

export default function FaceCam() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [distance, setDistance] = useState<number | null>(null);

  // Load models
  async function loadModels() {
    try {
      setError(null);
      const MODEL_URL = "/models";

      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);

      setModelsLoaded(true);
    } catch (e) {
      console.error(e);
      setError("No se pudieron cargar los modelos. Revisa /public/models y la ruta /models.");
    }
  }

  function euclideanDistance(a: number[], b: number[]) {
    return Math.sqrt(a.reduce((sum, val, i) => sum + (val - b[i]) ** 2, 0));
  }

  // Analyze canvas snapshot and save descriptor (REGISTER)
  async function analyzeSnapshotAndSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!modelsLoaded) {
      setError("Modelos no cargados todavia.");
      return;
    }

    setInfo(null);
    setDistance(null);

    const detection = await faceapi
      .detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      setError("No se detecto ninguna cara. Prueba con mas luz y mirando a camara.");
      return;
    }

    setError(null);

    const descriptor = Array.from(detection.descriptor);
    localStorage.setItem("face_descriptor_demo", JSON.stringify(descriptor));

    setInfo("REGISTRO OK: cara detectada y descriptor guardado en localStorage (face_descriptor_demo).");
  }

  // LOGIN: compare current descriptor with stored one
  async function loginWithFace() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!modelsLoaded) {
      setError("Modelos no cargados todavia.");
      return;
    }

    const stored = localStorage.getItem("face_descriptor_demo");
    if (!stored) {
      setError("No hay cara registrada. Pulsa primero 'Capturar y Registrar'.");
      return;
    }

    setInfo(null);
    setDistance(null);

    const storedDescriptor = JSON.parse(stored) as number[];

    const detection = await faceapi
      .detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      setError("No se detecto ninguna cara para el login.");
      return;
    }

    const currentDescriptor = Array.from(detection.descriptor);
    const d = euclideanDistance(storedDescriptor, currentDescriptor);
    setDistance(d);

    const THRESHOLD = 0.55;

    if (d < THRESHOLD) {
      setError(null);
      setInfo(`LOGIN CORRECTO (distancia ${d.toFixed(3)} < ${THRESHOLD})`);
    } else {
      setInfo(null);
      setError(`LOGIN FALLIDO (distancia ${d.toFixed(3)} >= ${THRESHOLD})`);
    }
  }

  // Capture frame from video into canvas
  function capture(then: "save" | "login") {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const w = video.videoWidth;
    const h = video.videoHeight;

    if (!w || !h) {
      setError("La camara aun no esta lista (videoWidth/videoHeight = 0).");
      return;
    }

    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, w, h);

    if (then === "save") analyzeSnapshotAndSave();
    if (then === "login") loginWithFace();
  }

  function resetRegisteredFace() {
    localStorage.removeItem("face_descriptor_demo");
    setError(null);
    setInfo("Registro borrado. Vuelve a capturar para registrar de nuevo.");
    setDistance(null);
  }

  // Start camera + load models
  useEffect(() => {
    let stream: MediaStream | null = null;

    async function startCamera() {
      try {
        setError(null);

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });

        if (!videoRef.current) return;

        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        setCameraReady(true);
      } catch (e) {
        console.error(e);
        setError("No se pudo acceder a la camara. Revisa permisos del navegador.");
      }
    }

    startCamera();
    loadModels();

    return () => {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const statusText = error
    ? "Error en el flujo"
    : info
    ? "Accion completada"
    : !cameraReady || !modelsLoaded
    ? "Preparando camara y modelos"
    : "Listo para capturar";

  return (
    <section className={styles.root} aria-live="polite">
      <header className={styles.header}>
        <div className={styles.headerRow}>
          <div>
            <p className={styles.eyebrow}>Identificacion facial</p>
            <h2 className={styles.title}>Face Login</h2>
          </div>
          <div className={styles.chipRow} aria-label="Estado del sistema">
            <span
              className={`${styles.chip} ${cameraReady ? styles.chipReady : styles.chipLoading}`}
            >
              Camara {cameraReady ? "lista" : "cargando"}
              {!cameraReady && <span className={styles.loadingDot} aria-hidden />}
            </span>
            <span
              className={`${styles.chip} ${modelsLoaded ? styles.chipModels : styles.chipLoading}`}
            >
              Modelos {modelsLoaded ? "ok" : "cargando"}
              {!modelsLoaded && <span className={styles.loadingDot} aria-hidden />}
            </span>
            {distance !== null && (
              <span className={`${styles.chip} ${styles.chipDistance}`}>
                Distancia {distance.toFixed(3)}
              </span>
            )}
          </div>
        </div>
        <p className={styles.subtitle}>
          Registra una cara con una captura y luego valida la misma persona con otra captura.
        </p>
      </header>

      <div className={styles.statusRow}>
        <div className={styles.statusIndicator} aria-hidden />
        <p className={styles.statusText}>{statusText}</p>
      </div>

      {(error || info) && (
        <div
          className={`${styles.notice} ${error ? styles.noticeError : styles.noticeInfo}`}
          role={error ? "alert" : "status"}
        >
          <span className={styles.noticeIcon} aria-hidden>
            {error ? "!" : "✓"}
          </span>
          <span>{error || info}</span>
        </div>
      )}

      <div className={styles.mainGrid}>
        <div className={styles.videoCard}>
          <video ref={videoRef} playsInline muted className={styles.video} />
          {!cameraReady && (
            <div className={styles.videoOverlay}>
              <div className={styles.loaderRing} aria-hidden />
              <div>
                <p className={styles.overlayTitle}>Iniciando camara</p>
                <p className={styles.overlaySubtitle}>Concede permisos si es necesario.</p>
              </div>
            </div>
          )}
        </div>

        <div className={styles.sidePanel}>
          <div className={styles.steps}>
            <span className={styles.stepsLabel}>Pasos rapidos</span>
            <div className={styles.step}>1. Registra tu rostro con buena luz.</div>
            <div className={styles.step}>2. Prueba el login con otra captura.</div>
            <div className={styles.step}>3. Si falla, borra y registra de nuevo.</div>
          </div>

          <div className={styles.actions}>
            <button
              onClick={() => capture("save")}
              disabled={!cameraReady || !modelsLoaded}
              className={styles.primaryButton}
              aria-disabled={!cameraReady || !modelsLoaded}
            >
              Capturar y Registrar
            </button>

            <button
              onClick={() => capture("login")}
              disabled={!cameraReady || !modelsLoaded}
              className={styles.secondaryButton}
              aria-disabled={!cameraReady || !modelsLoaded}
            >
              Capturar y Comparar
            </button>

            <button onClick={resetRegisteredFace} className={styles.ghostButton}>
              Borrar registro
            </button>
          </div>

          <div className={styles.helperCard}>
            <p className={styles.helperTitle}>Consejo rapido</p>
            <p className={styles.helperText}>
              Evita contraluz y mantente centrado. Una captura estable mejora la distancia.
            </p>
          </div>
        </div>
      </div>

      <div className={styles.captureCard}>
        <div className={styles.captureLabel}>Captura actual</div>
        <canvas ref={canvasRef} className={styles.canvas} />
      </div>
    </section>
  );
}
