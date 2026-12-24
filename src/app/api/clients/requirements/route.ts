import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff, assertSameOrigin, audit } from "@/lib/clients/auth";
import { parseListParams, orderByFor } from "@/lib/clients/list";
import { requirementInclude, toRequirementRow } from "@/lib/clients/queries";
import { clientScopeWhere } from "@/lib/clients/scope";
import { parseClientRequirement, parseDueAt } from "@/lib/clients/validate";

/**
 * GET /api/clients/requirements — permission-scoped, filterable, paginated
 * requirement list (spec §7). POST creates ONE client + first requirement in
 * a single transaction (unique CLPC-#### code, server timestamp, staff
 * attribution, duplicate-phone guard — spec §5).
 */
export async function GET(req: NextRequest) {
  const g = await requireStaff();
  if ("res" in g) return g.res;

  try {
    const { where, page, size, sort } = parseListParams(req.nextUrl, g.staff);
    const [total, rows] = await Promise.all([
      db.requirement.count({ where }),
      db.requirement.findMany({
        where,
        orderBy: orderByFor(sort),
        skip: (page - 1) * size,
        take: size,
        include: requirementInclude,
      }),
    ]);
    return Response.json({
      rows: rows.map(toRequirementRow),
      total,
      page,
      size,
    });
  } catch (e) {
    console.error("clients requirements GET", e);
    return Response.json({ error: "Could not load records" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const parsed = await parseClientRequirement(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  try {
    // duplicate-phone guard within the viewer's scope (spec §5) — the client
    // UI shows matches and can retry with force:true
    if (body.force !== true) {
      const dupes = await db.client.findMany({
        where: {
          archived: false,
          ...clientScopeWhere(staff),
          OR: [
            { phone: parsed.client.phone },
            ...(parsed.client.altPhone ? [{ altPhone: parsed.client.altPhone }] : []),
          ],
        },
        select: { id: true, code: true, name: true, phoneDisplay: true },
        take: 5,
      });
      if (dupes.length) {
        return Response.json(
          { error: "A client with this phone number already exists", matches: dupes },
          { status: 409 }
        );
      }
    }

    const dueAt = parseDueAt(body.dueAt);

    const result = await db.$transaction(async (tx) => {
      const counter = await tx.clientCounter.upsert({
        where: { id: "client" },
        create: { id: "client", value: 1 },
        update: { value: { increment: 1 } },
      });
      const code = `CLPC-${String(counter.value).padStart(4, "0")}`;

      const client = await tx.client.create({
        data: {
          code,
          name: parsed.client.name,
          phone: parsed.client.phone,
          phoneDisplay: parsed.client.phoneDisplay,
          altPhone: parsed.client.altPhone,
          altPhoneDisplay: parsed.client.altPhoneDisplay,
          createdByStaffId: staff.id,
        },
      });

      const requirement = await tx.requirement.create({
        data: {
          clientId: client.id,
          categoryId: parsed.requirement.categoryId,
          summary: parsed.requirement.summary,
          description: parsed.requirement.description,
          societyId: parsed.requirement.societyId,
          phaseId: parsed.requirement.phaseId,
          blockId: parsed.requirement.blockId,
          locationText: parsed.requirement.locationText,
          sizeMarla: parsed.requirement.sizeMarla,
          sizeSqft: parsed.requirement.sizeSqft,
          budgetMin: parsed.requirement.budgetMin,
          budgetMax: parsed.requirement.budgetMax,
          details: parsed.requirement.details,
          status: parsed.requirement.status,
          assignedStaffId: staff.id,
          createdByStaffId: staff.id,
        },
      });

      // optional first follow-up date straight from the form (server timestamp
      // for the entry itself; dueAt is the only caller-set date, spec §5)
      if (dueAt) {
        await tx.followUp.create({
          data: {
            requirementId: requirement.id,
            note: "First follow-up scheduled at record creation",
            dueAt,
            createdByStaffId: staff.id,
          },
        });
        if (!["CLOSED", "NOT_INTERESTED"].includes(requirement.status)) {
          await tx.requirement.update({
            where: { id: requirement.id },
            data: { status: "FOLLOW_UP" },
          });
        }
      }

      return { client, requirement };
    });

    await audit(staff.id, "CLIENT_CREATE", "client", result.client.id, {
      code: result.client.code,
      name: result.client.name,
    });
    await audit(staff.id, "REQUIREMENT_CREATE", "requirement", result.requirement.id, {
      clientCode: result.client.code,
      category: parsed.requirement.categoryId,
    });

    const full = await db.requirement.findUnique({
      where: { id: result.requirement.id },
      include: requirementInclude,
    });

    return Response.json(
      {
        client: {
          id: result.client.id,
          code: result.client.code,
          name: result.client.name,
          phone: result.client.phone,
          phoneDisplay: result.client.phoneDisplay,
          archived: false,
        },
        requirement: full ? toRequirementRow(full) : null,
      },
      { status: 201 }
    );
  } catch (e) {
    console.error("clients requirements POST", e);
    return Response.json({ error: "Could not save the client. Please try again." }, { status: 500 });
  }
}
