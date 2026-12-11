import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp";
import { PUBLIC_URL, verifyBearer } from "@/lib/tokens";

async function handle(req: Request) {
  if (!(await verifyBearer(req))) {
    return Response.json(
      { error: "invalid_token", error_description: "Anmeldung erforderlich" },
      {
        status: 401,
        headers: { "WWW-Authenticate": `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp", scope="mcp"` },
      },
    );
  }
  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export { handle as GET, handle as POST, handle as DELETE };
