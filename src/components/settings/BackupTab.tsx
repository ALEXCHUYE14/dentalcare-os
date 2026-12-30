import { DatabaseBackup, Download } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/supabase';
import { downloadBackup } from '../../services/backup';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Primitives';

export function BackupTab() {
  const toast = useToast();
  const [progress, setProgress] = useState<number | null>(null);

  const run = async () => {
    setProgress(0);
    try {
      const { patients } = await downloadBackup((done, total) => setProgress(Math.round((done / total) * 100)));
      toast.success(`Copia descargada (${patients} pacientes)`);
    } catch (e) {
      toast.error(`No se descargó la copia: ${errorMessage(e)}`);
    } finally {
      setProgress(null);
    }
  };

  return (
    <Card>
      <CardHeader title="Copia de los datos" subtitle="Descarga en un archivo toda la información registrada" icon={<DatabaseBackup />} />
      <div className="space-y-3 p-4 text-sm text-slate-600">
        <p>
          <b>Incluye:</b> pacientes, historias clínicas, odontogramas, citas, presupuestos, pagos, caja, gastos, laboratorio, inventario, configuración y auditoría.
        </p>
        <p>
          <b>No incluye:</b> las contraseñas ni las imágenes (radiografías, fotos y logo). Para una copia con todo, usa el respaldo completo que explica el archivo
          docs/RESPALDO.md.
        </p>
        <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
          El archivo contiene datos de salud de tus pacientes. Guárdalo en un lugar seguro, no lo envíes por chat ni lo dejes en un equipo compartido.
        </p>
      </div>
      <div className="flex justify-end border-t border-slate-100 px-4 py-3">
        <Button icon={<Download />} onClick={run} loading={progress !== null}>
          {progress === null ? 'Descargar copia' : `Preparando… ${progress} %`}
        </Button>
      </div>
    </Card>
  );
}
