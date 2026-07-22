import { NextResponse, type NextRequest } from "next/server";

// Gate everything behind SCOUT_ACCESS_TOKEN when it is set. When unset the
// app is assumed to be a localhost single-operator tool and stays open --
// do NOT deploy anywhere public without setting the token (see .env.example).

export function middleware(req: NextRequest) {
  const expected = process.env.SCOUT_ACCESS_TOKEN;
  if (!expected) return NextResponse.next();
  if (req.nextUrl.pathname === "/login") return NextResponse.next();
  const cookie = req.cookies.get("scout_token")?.value;
  if (cookie === expected) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
