import { useNavigate } from "react-router-dom";

// Spesa e meal prep stanno sotto una sola voce (Nave 8/12), con le due sezioni a un tocco.
// Il cambio di sezione non allunga la cronologia: "indietro" torna sempre al piano.
export const KITCHEN_TITLE = "Spesa e meal prep";
export const KITCHEN_BACK = { to: "/alimentazione", label: "Il tuo piano" };

export default function KitchenTabs({ current }) {
  const navigate = useNavigate();
  const tabs = [["prep", "Meal prep", "/cucina"], ["spesa", "Spesa", "/cucina/spesa"]];
  return (
    <div className="seg kitchen-tabs" role="tablist" aria-label="Sezione">
      {tabs.map(([key, label, to]) => (
        <button key={key} type="button" role="tab" className="seg-btn" aria-selected={current === key}
          onClick={() => current !== key && navigate(to, { replace: true })}>{label}</button>
      ))}
    </div>
  );
}
