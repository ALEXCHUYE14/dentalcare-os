import { Component, type ReactNode } from 'react';
import { Button } from './Button';

/** Evita la pantalla en blanco: si una vista falla, el resto del sistema sigue disponible. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // Tras publicar una versión nueva, una pestaña antigua puede pedir archivos que ya no existen
    const outdated = /dynamically imported module|module script failed|Failed to fetch/i.test(error.message);
    return (
      <div className="mx-auto max-w-md space-y-4 py-16 text-center" role="alert">
        <h2 className="text-lg font-semibold">{outdated ? 'Hay una versión nueva del sistema' : 'Esta pantalla tuvo un problema'}</h2>
        <p className="text-sm text-slate-500">
          {outdated ? 'Recarga la página para continuar.' : 'La información guardada no se ha perdido. Recarga la página para continuar.'}
        </p>
        <Button onClick={() => window.location.reload()}>Recargar</Button>
      </div>
    );
  }
}
