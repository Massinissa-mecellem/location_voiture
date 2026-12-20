import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { reservationsApi } from "../../shared/api";
import { Button, getErrorMessage, LoadingState, Modal } from "../../shared/components";
import type { Reservation } from "../../shared/types";

export function ContractPreview({
  reservation,
  onClose,
}: {
  reservation: Reservation;
  onClose: () => void;
}) {
  const contract = useQuery({
    queryKey: ["contract", reservation.id],
    queryFn: () => reservationsApi.contract(reservation.id),
  });

  return (
    <Modal title="Aperçu du contrat" onClose={onClose}>
      <div className="contract-preview">
        <div className="contract-preview-toolbar">
          <div>
            <strong>{contract.data?.contractNumber ?? `CON-${reservation.number}`}</strong>
            <span>{contract.data?.agency.name ?? "FM_CARE"}</span>
          </div>
          <div className="contract-preview-actions">
            <a
              className="button button-secondary"
              href={reservationsApi.contractUrl(reservation.id, true)}
              download
            >
              <Download size={15} /> Télécharger le PDF
            </a>
            <a
              className="button button-secondary"
              href={reservationsApi.contractUrl(reservation.id)}
              target="_blank"
              rel="noreferrer"
            >
              <Printer size={15} /> Imprimer
            </a>
          </div>
        </div>
        {contract.isPending ? (
          <LoadingState />
        ) : contract.isError ? (
          <div className="error-state">{getErrorMessage(contract.error)}</div>
        ) : (
          <iframe
            className="contract-pdf-frame"
            src={reservationsApi.contractUrl(reservation.id)}
            title={`Aperçu du contrat ${contract.data.contractNumber}`}
          />
        )}
        <div className="form-actions">
          <Button variant="secondary" onClick={onClose}>Fermer</Button>
        </div>
      </div>
    </Modal>
  );
}
