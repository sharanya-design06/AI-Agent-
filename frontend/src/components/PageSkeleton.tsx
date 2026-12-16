export default function PageSkeleton() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-10" role="status" aria-label="Loading">
      <div className="mx-auto h-24 w-24 animate-pulse rounded-full bg-maxi-100" />
      <div className="h-6 animate-pulse rounded-full bg-maxi-100" />
      <div className="h-24 animate-pulse rounded-3xl bg-maxi-50" />
    </div>
  )
}
