import { useNavigate } from "react-router-dom";

// "Indietro" vero (Nave 6/12): se si è arrivati da una schermata dell'app si torna lì, con la vista com'era;
// solo aprendo il link da fuori (notifica, segnalibro) si va alla schermata indicata.
export function useBack(fallback) {
  const navigate = useNavigate();
  return e => {
    if ((window.history.state?.idx ?? 0) > 0) { e?.preventDefault?.(); navigate(-1); }
    else if (e?.currentTarget?.tagName !== "A") navigate(fallback);
  };
}
