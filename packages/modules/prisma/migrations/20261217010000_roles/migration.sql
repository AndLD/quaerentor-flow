-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "permissions" TEXT[],
    "built_in" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL,
    "granted_by" UUID,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The super-admin role (record 0005): every permission of the catalog; a migration that adds a permission adds it here too
INSERT INTO "roles" ("id", "name", "permissions", "built_in", "created_at") VALUES (
    '00000000-0000-4000-8000-000000000001',
    'super-admin',
    ARRAY[
        'dashboard.view', 'users.view', 'users.manage', 'users.security', 'users.limits', 'users.deletion',
        'signup.manage', 'waitlist.approve', 'bots.view', 'bots.manage', 'runs.view', 'runs.manage',
        'posts.view', 'posts.takedown', 'posts.resend', 'library.manage', 'library.review', 'outlets.manage',
        'requests.view', 'requests.block', 'defaults.manage', 'plans.manage', 'queues.manage', 'runners.manage',
        'maintenance.manage', 'content.manage', 'legal.manage', 'notices.send', 'emails.view', 'analytics.view',
        'audit.view', 'roles.manage', 'admins.manage', 'promo.manage', 'support.view', 'support.manage',
        'referrals.manage'
    ],
    true,
    CURRENT_TIMESTAMP
);
