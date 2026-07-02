import Loader from "./Loader";

export default function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Loader size="lg" />
    </div>
  );
}
