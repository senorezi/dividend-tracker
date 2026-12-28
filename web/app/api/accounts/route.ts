import { authServices, dividendServices, siteUrl } from "@/composition";
import { accountsResponse, type AccountsDeps } from "../_lib/accounts";

// POST /api/accounts: add an account (signed in, from this site). PUT: rename one.
// DELETE /api/accounts?id=2: remove one and its holdings.
function deps(): AccountsDeps {
  return {
    auth: authServices(),
    siteUrl: siteUrl(),
    add: (owner, name) => dividendServices().addAccount(owner, name),
    rename: (owner, id, name) => dividendServices().renameAccount(owner, id, name),
    remove: (owner, id) => dividendServices().removeAccount(owner, id),
  };
}

export async function POST(request: Request) {
  return accountsResponse(request, deps());
}

export async function PUT(request: Request) {
  return accountsResponse(request, deps());
}

export async function DELETE(request: Request) {
  return accountsResponse(request, deps());
}
