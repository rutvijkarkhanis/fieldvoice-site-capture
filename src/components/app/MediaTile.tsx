import { FileText } from "lucide-react";

export function MediaTile({ type, name, url, className }: { type: string; name: string; url?: string; className: string }) {
  if (type === "application/pdf") return <span className={`${className} flex flex-col items-center justify-center gap-1 bg-secondary p-2 text-xs`}><FileText className="h-6 w-6" /><span className="w-full truncate text-center">{name}</span></span>;
  if (!url) return <span className={`${className} bg-secondary`} />;
  return type.startsWith("video/") ? <video src={`${url}#t=0.1`} aria-label={name} muted playsInline preload="metadata" className={`${className} bg-secondary object-cover`} /> : <img src={url} alt={name} className={`${className} object-cover`} />;
}
