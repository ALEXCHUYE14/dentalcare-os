import type { ClinicalDocument, Patient, TenantConfig } from '../../types';
import { DOC_KINDS } from '../../utils/constants';
import { ageFrom, docNumber, fmtDate, fullName } from '../../utils/format';
import { Ticket } from '../ui/Ticket';

/** Receta, indicaciones, constancia o referencia para tiquetera de 80 mm. */
export function ClinicalTicket({ doc, patient, config }: { doc: ClinicalDocument; patient: Patient; config: TenantConfig | null }) {
  const age = ageFrom(patient.birth_date);
  const doctor = doc.doctor;
  const isRx = doc.kind === 'receta';
  return (
    <Ticket config={config} title={doc.title} number={docNumber(DOC_KINDS[doc.kind].prefix, doc.number)} date={fmtDate(doc.created_at)}>
      <section>
        <p>
          Paciente: <b>{fullName(patient)}</b>
        </p>
        {patient.document_number && (
          <p>
            {patient.document_type}: {patient.document_number}
          </p>
        )}
        {age !== null && <p>Edad: {age} años</p>}
        {isRx && patient.allergies.length > 0 && (
          <p>
            <b>ALERGIAS: {patient.allergies.join(', ')}</b>
          </p>
        )}
      </section>
      {isRx && doc.items.length > 0 && (
        <section>
          {doc.items.map((it, i) => (
            <div key={i} className="ticket-item">
              <p>
                <b>
                  {i + 1}. {it.drug}
                </b>
              </p>
              <p>{[it.dose, it.frequency && `cada ${it.frequency}`, it.duration && `por ${it.duration}`].filter(Boolean).join(' - ')}</p>
              {it.notes && <p>{it.notes}</p>}
            </div>
          ))}
        </section>
      )}
      {doc.body && (
        <section>
          {isRx && (
            <p>
              <b>Indicaciones</b>
            </p>
          )}
          <p className="ticket-pre">{doc.body}</p>
        </section>
      )}
      <footer className="ticket-center ticket-sign">
        <p>
          <b>{doctor?.full_name ? `Dr(a). ${doctor.full_name}` : 'Firma y sello del profesional'}</b>
        </p>
        {doctor?.specialty && <p>{doctor.specialty}</p>}
        {doctor?.license_number && <p>COP {doctor.license_number}</p>}
      </footer>
    </Ticket>
  );
}
