import "dotenv/config";
import {
  closeAdminAuthPool,
  createAdminAccount,
} from "../server/adminAuth";

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const name = process.env.ADMIN_NAME;
  const password = process.env.ADMIN_PASSWORD;
  const role = process.env.ADMIN_ROLE || "super_admin";

  if (!email || !name || !password) {
    throw new Error("Set ADMIN_EMAIL, ADMIN_NAME, and ADMIN_PASSWORD before running this command.");
  }
  if (role !== "super_admin" && role !== "group_manager") {
    throw new Error("ADMIN_ROLE must be super_admin or group_manager.");
  }

  await createAdminAccount({ email, name, password, role });
  console.log(`Administrator account ready for ${email.trim().toLowerCase()}.`);
}

main()
  .catch(error => {
    console.error("[Create admin]", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeAdminAuthPool);
