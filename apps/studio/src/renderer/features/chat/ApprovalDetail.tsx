export default function ApprovalDetail({ text }: { readonly text: string }) {
  return (
    <pre className="m-0 max-h-48 w-full overflow-auto rounded-control bg-main-850 px-2.5 py-2 font-mono text-[12px] break-words whitespace-pre-wrap text-main-100">
      {text}
    </pre>
  );
}
