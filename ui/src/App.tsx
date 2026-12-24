import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

export function App() {
  const [status, setStatus] = useState("Conectando con el motor…");

  useEffect(() => {
    invoke<string>("engine_version")
      .then((version) => setStatus(`Motor Rust conectado · v${version}`))
      .catch((error) => setStatus(`Sin conexión con el motor: ${error}`));
  }, []);

  return (
    <main className="welcome">
      <h1>Lector de cómics</h1>
      <p>La base está lista. La apertura de archivos CBZ llega en la siguiente etapa.</p>
      <p className="status" role="status">
        {status}
      </p>
    </main>
  );
}
