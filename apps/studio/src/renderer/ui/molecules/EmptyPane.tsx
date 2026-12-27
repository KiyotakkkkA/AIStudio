import EmptyState, { type EmptyStateProps } from "./EmptyState";

export default function EmptyPane(props: Omit<EmptyStateProps, "compact">) {
  return (
    <div className="flex min-h-72 items-center justify-center p-4.5">
      <EmptyState {...props} />
    </div>
  );
}
