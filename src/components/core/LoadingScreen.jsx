import Loader from "./Loader";

export default function LoadingScreen({ label = "Loading…" }) {
  return (
    <div className="flex min-h-[60vh] w-full flex-1 items-center justify-center p-6">
      <Loader size="lg" centered label={label} />
    </div>
  );
}
