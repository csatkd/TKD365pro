import { useEffect } from 'react';

interface ScriptProps {
  id?: string;
  src?: string;
  type?: string;
  strategy?: string;
  async?: boolean;
  dangerouslySetInnerHTML?: { __html: string };
  children?: string;
  onLoad?: () => void;
}

/** Replacement for next/script: injects the script into document.head once. */
export default function Script({ id, src, type, dangerouslySetInnerHTML, children, onLoad }: ScriptProps) {
  useEffect(() => {
    if (id && document.getElementById(id)) return;
    if (src && document.querySelector('script[src="' + src + '"]')) return;
    const el = document.createElement('script');
    if (id) el.id = id;
    if (type) el.type = type;
    if (src) {
      el.src = src;
      el.async = true;
      if (onLoad) el.addEventListener('load', onLoad);
    } else {
      el.text = dangerouslySetInnerHTML?.__html ?? children ?? '';
    }
    document.head.appendChild(el);
  }, [id, src, type]);
  return null;
}
