import { useMemo } from "react";
import FeesBoard, { feeLinks } from "../fees/FeesBoard.jsx";

// Tutte le quote della piattaforma, con il coach di ogni atleta.
export default function FeesSection({ data, item, onGo, onChanged }) {
  const links = useMemo(() => {
    const byId = Object.fromEntries(data.people.map(p => [p.id, p]));
    return feeLinks(data.links, id => byId[id]);
  }, [data]);
  return <FeesBoard showCoach fees={data.fees} links={links} item={item} onItem={id => onGo("quote", { item: id })} onChanged={onChanged} />;
}
