import useTrafficTracker from "../../hooks/useTrafficTracker";

/** Mounts the visit tracker for every route. Renders nothing. */
export default function TrafficTracker() {
  useTrafficTracker();
  return null;
}
