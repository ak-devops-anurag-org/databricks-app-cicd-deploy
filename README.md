# Databricks Apps CI/CD POC (Azure + Azure DevOps)

Step-by-step runbook to deploy a Databricks App using Databricks Asset Bundles (DABs), Azure User-Assigned Managed Identity (UAMI), and Azure DevOps Pipelines—without static secrets or PATs.

---

## 1. Azure Infrastructure Setup
* **Create or select a Resource Group** in your target Azure subscription.
* **Create an Azure Databricks Workspace** inside that Resource Group:
  * Select **Serverless** workspace type (avoids idle VNet/NAT Gateway costs).
  * Select **Premium** pricing tier (required for Databricks Apps and RBAC).
  * Note the **Workspace URL** from the Overview blade once deployed.
* **Create a User-Assigned Managed Identity (UAMI)** in the same Resource Group.
  * Copy the **Client ID** from the UAMI's Overview blade (do not use the Object/Principal ID).
* **Assign Least-Privilege Azure RBAC to the UAMI:**
  * Go to the Resource Group (or Subscription) → **Access control (IAM)** → **Add role assignment**.
  * Assign the **Reader** role to the UAMI.

---

## 2. Databricks Workspace Identity Setup
* Open your **Azure Databricks Workspace**.
* Navigate to **Profile (top-right)** → **Settings** → **Identity and access** → **Service principals** → **Manage**.
* Click **Add service principal**:
  * Search for the **UAMI Client ID** in the dropdown if it already exists at the Databricks Account level.
  * Otherwise, click **Add new** → select **Microsoft Entra ID managed** → paste the **UAMI Client ID** → click **Add**.
  * *(If you hit a `409` conflict, open `accounts.azuredatabricks.net` → **User management** to locate/assign the existing Service Principal or remove any accidental User entry with that ID.)*
* Open the added Service Principal → **Configurations** → **Entitlements**:
  * Enable **Workspace access** and **Admin access** (for POC app creation).
  * Verify **Status** is **Active**.

---

## 3. Azure DevOps Service Connection Setup
* In **Azure DevOps**, go to **Project Settings** → **Service connections** → **New service connection**.
* Select **Azure Resource Manager** → **Workload Identity Federation (manual)** (or **Managed Identity**).
* Link the connection to the **UAMI** created in Step 1 and configure the federated credential on the UAMI in Azure Portal.
* Name the service connection (e.g., `sc-dbx-app-deploy`), grant access permission to pipelines, verify, and save.

---

## 4. Repository & Pipeline Setup
* Push your application source code, Databricks Asset Bundle definition, and Azure DevOps pipeline file to your Azure Repo (`main` branch).
* Update your bundle and pipeline variables with:
  * **Workspace Host URL** (from Step 1)
  * **UAMI Client ID** (from Step 1—do *not* use the Azure DevOps Service Connection ID)
  * **Service Connection Name** (from Step 3)
* In **Azure DevOps** → **Pipelines** → **New pipeline**, select **Azure Repos Git**, pick your repository, and point to your existing YAML pipeline file.
* Run the pipeline and approve environment permissions on the first run if prompted.
  * Stage 1 (`Validate`): Installs Databricks CLI and validates the bundle against the workspace.
  * Stage 2 (`Deploy`): Runs `bundle deploy` (syncs code & metadata) followed by `bundle run` (triggers the live compute rollout).

---

## 5. Verification & Testing
* In the Databricks Workspace, go to **Compute** → **Apps** and open your deployed app.
* Confirm **Compute status** is **Running** and the latest **Deployment** shows **Succeeded**.
* Click the **App URL** to test the live endpoints in your browser (authenticated via Entra ID SSO).
* Open the **Logs** tab to verify clean startup and request logs.
* **End-to-End CI/CD Test:** Push a small change to `main`, wait for the pipeline to finish, and refresh the App URL to confirm the updated snapshot is live.

---

### CI/CD identity and configuration

- **Azure DevOps and Databricks identity** — Azure DevOps authenticates through the `sc-dbx-app-deploy` service connection. Databricks registers the same user-assigned managed identity (UAMI) as a workspace service principal so the pipeline can deploy and run the app.
- **`azure-pipelines.yml`** — Triggers on pushes to `main`, installs the Databricks CLI, validates the `dev` bundle, then runs `bundle deploy` and `bundle run` after validation succeeds.
- **`databricks.yml`** — Defines the bundle, target workspace, app source, compute size, and permissions.

### Serverless compute and cost

- Databricks Apps run on managed serverless compute and accrue DBU charges while compute is running.
- The bundle comment lists these compute sizes:

  | Size | vCPUs | RAM | DBU rate |
  | --- | ---: | ---: | --- |
  | `MEDIUM` (default) | 2 | 6 GB | 0.5 DBU/hour |
  | `LARGE` | 4 | 16 GB | |
  | `XLARGE` | 8 | 32 GB | |

- Standard Databricks Apps keep compute running when idle. They have no built-in scale-to-zero or automatic stop on inactivity.
- Create two scheduled Databricks Jobs or Azure DevOps pipelines to run `databricks apps start` and `databricks apps stop` at the start and end of business hours (for example, 9 AM–6 PM, Monday–Friday). Estimated compute savings are roughly 75% compared with running around the clock.

### Scaling up and down

- Change `compute_size` in `databricks.yml` and rerun the pipeline to scale up from `MEDIUM` to `LARGE` or back down.
- Databricks provisions a new serverless container at the requested size, restarts the app on it, and switches traffic over. Allow for brief downtime and an estimated 1–3 minute cold start.

### Deployment permissions

| Layer | Role or permission | Purpose |
| --- | --- | --- |
| Azure IAM | `Reader` on the resource group or subscription for the UAMI | Lets Azure DevOps validate the service connection and locate the workspace. Workspace admin access is granted separately in Databricks. |
| Azure DevOps | Project Admin or Endpoint Creator, plus Contributor access to repos and pipelines | Lets the setup user create the service connection, push code, and create or run YAML pipelines. Authorize the pipeline to use the connection. |
| Databricks | Workspace access for the UAMI, plus workspace admin for first-time POC app creation or `CAN_MANAGE` on an existing app | Lets the pipeline deploy the bundle, create or update the app as permitted, and run it. |

### App access

- Workspace access and app access are granted separately. By default, workspace admins and the app creator (the CI/CD UAMI in this POC) can open the app.
- **`CAN_USE`** allows users to open the app URL and use the app. Logs, compute controls, and deployments require management access. This bundle grants `CAN_USE` to the workspace `users` group and the configured teammate.
- **`CAN_MANAGE`** allows the holder to deploy the app, start or stop compute, view logs, and edit app permissions. This bundle grants `CAN_MANAGE` to the CI/CD UAMI.
