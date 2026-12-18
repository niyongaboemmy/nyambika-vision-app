import { redirect } from "next/navigation";

/** Saved looks are the "Kept" part of the one library. */
export default function Saved() {
  redirect("/looks?show=kept");
}
