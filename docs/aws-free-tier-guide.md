# Deploying on the AWS Free Tier: Step-by-Step Guide

This guide takes you from an AWS account to the skin disease web app running live at `http://<your-server-ip>/`,
staying within the AWS Free Tier. It takes about 20–30 minutes, and you don't need any prior AWS experience.

**What you will build:** one small Linux server (an EC2 instance) running the Node.js website behind nginx (or Apache), and a
managed MySQL database (RDS) for the blog, contact form and staff accounts.

```
Browser ──HTTP :80──► EC2 t3.micro (Amazon Linux 2023)
                       ├── nginx or Apache (port 80)
                       └── Node.js app (port 3000) ── DenseNet121.onnx
                                │
                                └──MySQL :3306 (private, TLS)──► RDS db.t4g.micro / db.t3.micro (MySQL)
```

---

## Contents
1. [Understand what is free](#1-understand-what-is-free)
2. [Check your account's plan and credits](#2-check-your-accounts-plan-and-credits)
3. [Set up a spending alert (do this first)](#3-set-up-a-spending-alert-do-this-first)
4. [Choose a region](#4-choose-a-region)
5. [Launch the server](#5-launch-the-server)
6. [Connect to the server](#6-connect-to-the-server)
7. [Install the app (one command)](#7-install-the-app-one-command)
7b. [Add the database (AWS RDS)](#7b-add-the-database-aws-rds)
8. [Open and test the app](#8-open-and-test-the-app)
9. [Everyday use: stop, start, update](#9-everyday-use-stop-start-update)
10. [Checklist: stay inside the free tier](#10-checklist-stay-inside-the-free-tier)
11. [Clean up when the project is finished](#11-clean-up-when-the-project-is-finished)
12. [Troubleshooting](#12-troubleshooting)

---

## 1. Understand what is free
AWS changed its free tier in **July 2025**. What you get depends on **when the AWS account was created**:

| | Account created **on or after 15 July 2025** | Account created **before 15 July 2025** (legacy) |
|---|---|---|
| How it works | **Credits:** $100 at sign-up, plus up to $100 more for trying services | **Free hours:** 750 hours a month of a micro server |
| How long | **Free plan:** 6 months, or until credits run out, whichever comes first | 12 months from account creation |
| Free server types | `t3.micro`, `t3.small`, `t4g.micro`, `t4g.small`, `c7i-flex.large`, `m7i-flex.large` | `t2.micro` or `t3.micro` |
| What happens at the end | **Free plan:** the account closes, and you are **not** charged unless you upgrade to the Paid plan. **Paid plan:** normal prices start | Normal prices start |

**For this project, choose `t3.micro`.** It's free on both kinds of account. One server running 24/7 uses about
730 hours a month, so it fits inside 750 hours. On a credits account it uses only a small part of the credits.

> **Using a shared or university account?** The free tier belongs to the **AWS account**, not to your login. If a
> teammate or your university owns the account and you sign in as an IAM user, ask the owner which plan the
> account is on. Each person should have **their own IAM login**; never share one password.

---

## 2. Check your account's plan and credits
1. Sign in at https://console.aws.amazon.com/.
2. In the top search bar, type **Billing** and open **Billing and Cost Management**.
3. In the left menu, open **Free Tier**. It shows your plan (Free or Paid), remaining **credits** and their expiry
   date, or for legacy accounts, your free-tier usage this month.
4. Open **Credits** in the left menu to see the credit balance.

> If you see *"You don't have permission"*, your IAM user can't see billing. Ask the account owner to check, or to
> give you billing access.

---

## 3. Set up a spending alert (do this first)
This emails you **before** anything costs money.

1. **Billing and Cost Management → Budgets → Create budget**.
2. Choose **Use a template (simplified)**, then **Zero spend budget**.
3. Budget name: `zero-spend`. Email: your email address.
4. Click **Create budget**.

AWS now emails you as soon as anything starts costing real money. If that happens, check
[section 10](#10-checklist-stay-inside-the-free-tier).

---

## 4. Choose a region
The region is where your server physically runs. Choose one **close to your users** so the app feels fast.
- **Bangladesh / South Asia:** `Asia Pacific (Mumbai) ap-south-1` or `Asia Pacific (Singapore) ap-southeast-1`

Select it in the **region menu at the top-right** of the console **before** launching anything. Everything you
create lives in that region, so if you can't find your server later, check you're in the same region.

---

## 5. Launch the server
1. In the top search bar, type **EC2** and open it.
2. Click the orange **Launch instance** button.
3. Fill in the form:

| Field | What to choose |
|-------|----------------|
| **Name** | `skin-disease-api` |
| **Application and OS Images** | **Amazon Linux**, then **Amazon Linux 2023 AMI**. Check it says **Free tier eligible** |
| **Architecture** | **64-bit (x86)** |
| **Instance type** | **`t3.micro`**. It should say **Free tier eligible**; if not, see [Troubleshooting](#12-troubleshooting) |
| **Key pair (login)** | Click **Create new key pair**. Name: `skin-key`, type **RSA**, format **.pem**. Click **Create key pair**. The file `skin-key.pem` downloads; **keep it safe**, because AWS can't give it to you again |
| **Network settings** | Click **Edit** if needed, keep **Create security group**, then:<br>✅ **Allow SSH traffic from** → **Anywhere (0.0.0.0/0)**, needed for the browser connection in step 6. Login still requires the key, so this is safe enough for a student project<br>✅ **Allow HTTP traffic from the internet**<br>☐ HTTPS: not needed now |
| **Configure storage** | **20 GiB**, type **gp3**. Don't go above 30 GiB |
| **Advanced details** | Leave as is |

4. On the right, check the **Summary** says **1** instance, then click **Launch instance**.
5. Click **View all instances**. Wait until **Instance state = Running** and **Status check = 2/2 checks passed**
   (1–3 minutes; press refresh 🔄).
6. Click the instance and copy its **Public IPv4 address**, for example `13.234.56.78`. You'll need it.

---

## 6. Connect to the server
You need a terminal on the server. Option A is the easiest.

### Option A: In the browser (no software needed)
1. In **EC2 → Instances**, tick your instance and click **Connect** (top).
2. Choose the **EC2 Instance Connect** tab. Username: `ec2-user`.
3. Click **Connect**. A black terminal opens in a new browser tab. You're on the server.

### Option B: From your PC with SSH
Windows 10/11 has SSH built in. Open **PowerShell** in the folder where `skin-key.pem` is:
```powershell
ssh -i skin-key.pem ec2-user@<PUBLIC_IP>
```
Type `yes` the first time. If Windows says the key's permissions are too open, run:
```powershell
icacls skin-key.pem /inheritance:r /grant:r "$($env:USERNAME):R"
```

---

## 7. Install the app (one command)
In the server terminal, paste these lines and press Enter:
```bash
sudo dnf install -y git
git clone https://github.com/zahirulnahid/skin-disease-recognition-dl.git app
cd app/api && bash deploy/setup-ec2.sh
```
The script runs for about 3–5 minutes and does everything:
- adds 1 GB of swap memory (the t3.micro only has 1 GB of RAM),
- installs Node.js 22, and nginx unless Apache (`httpd`) is already installed, in which case Apache is reused,
- installs the app's packages,
- creates the settings file `.env` with a random **first-admin password** (the classifier is public: no API key),
- runs the app as a background service that restarts automatically, also after a reboot,
- puts the web server (nginx or Apache) in front on port 80. If Apache was showing its own page, the app replaces it.

At the end it prints something like:
```
==> Done.  Website: http://13.234.56.78/    Health: http://13.234.56.78/health
    API key     : none (classifier is public)
    Database    : NOT connected - blog/contact/admin disabled. Set DB_* in .env, then: sudo systemctl restart skin-api
    Logs        : sudo journalctl -u skin-api -f
```
The classifier already works now. **"Database: NOT connected" is expected at this point**: the next step adds it.
Anyone with the link can use the classifier; it is rate-limited to 30 predictions per minute per visitor.

---

## 7b. Add the database (AWS RDS)

> **Free and quickest option: MySQL on the same server.** Instead of RDS you can run MariaDB (MySQL-compatible) on
> the EC2 instance itself. It costs nothing extra, is reachable only from the server, and takes about 2 minutes:
> ```bash
> cd ~/app/api && bash deploy/setup-local-mysql.sh
> ```
> It prints the staff login when it finishes. Back up with `sudo mysqldump skin_app > ~/skin_app-backup.sql`.
> Use RDS below if you want a managed database with automatic backups.
The blog, contact form and staff login store their data in MySQL. On AWS we use **Amazon RDS**, a managed MySQL
database that AWS backs up and patches for you.

### Free tier for RDS
| Account created on/after 15 July 2025 | Account created before 15 July 2025 (legacy) |
|---|---|
| Paid from your **credits**. A `db.t4g.micro` / `db.t3.micro` running 24/7 uses only a small part of them | **750 hours/month** of `db.t2.micro`, `db.t3.micro` or `db.t4g.micro` (Single-AZ), **20 GB** storage and **20 GB** backups, for 12 months |

### Create the database
1. In the top search bar, type **RDS** and open **Aurora and RDS**. Check the **region** (top-right) is the
   **same as your EC2 server**.
2. Click **Create database**.
3. Fill in the form:

| Field | What to choose |
|-------|----------------|
| **Creation method** | **Standard create** |
| **Engine** | **MySQL** (default version is fine) |
| **Templates** | **Free tier** (if shown), otherwise **Dev/Test** |
| **Availability** | **Single-AZ DB instance**. ⚠️ Not Multi-AZ, which costs extra |
| **DB instance identifier** | `skin-db` |
| **Master username** | `admin` |
| **Credentials management** | **Self managed**. Type a strong password and **write it down**. (Don't choose *AWS Secrets Manager*, which is billed monthly) |
| **Instance class** | **Burstable classes** → **`db.t4g.micro`** or **`db.t3.micro`** |
| **Storage** | **General Purpose SSD**, **20 GiB**. **Untick** *Enable storage autoscaling* |
| **Connectivity → Compute resource** | **Connect to an EC2 compute resource**, then choose your **`skin-disease-api`** instance. AWS then creates the security groups so **only your server** can reach the database |
| **Public access** | **No** |
| **Database authentication** | Password authentication |
| **Monitoring** | Leave *Enhanced monitoring* **off** |
| **Additional configuration → Initial database name** | `skin_app` |
| **Backup retention** | 1 day (or 0 to switch backups off) |

4. Click **Create database**. If a pop-up offers add-ons, close it without choosing any.
5. Wait **5–10 minutes** until **Status = Available**.
6. Click **`skin-db`**. On the **Connectivity & security** tab, copy the **Endpoint**, for example
   `skin-db.abc123xyz.ap-south-1.rds.amazonaws.com`.

### Connect the app to the database
On the EC2 server (connect as in [step 6](#6-connect-to-the-server)):
```bash
nano ~/app/api/.env
```
Change these lines. Use your endpoint and the master password you chose:
```ini
DB_HOST=skin-db.abc123xyz.ap-south-1.rds.amazonaws.com
DB_USER=admin
DB_PASSWORD=YourMasterPassword
DB_NAME=skin_app
DB_SSL=true
ADMIN_EMAIL=you@example.com
```
Save with **Ctrl+O, Enter**, exit with **Ctrl+X**, then restart and check:
```bash
sudo systemctl restart skin-api
sleep 5; curl -s http://127.0.0.1/health; echo
grep ADMIN_PASSWORD ~/app/api/.env
```
The health output should contain `"connected":true`. On first connection the app creates all tables, the three
roles with their permissions, the **first admin account** (`ADMIN_EMAIL` + the `ADMIN_PASSWORD` shown by the last
command) and two example blog posts.

> **Test the database by hand (optional):** `sudo dnf install -y mariadb105`, then
> `mysql -h <ENDPOINT> -u admin -p skin_app` and run `SHOW TABLES;` and `SELECT * FROM roles;`.

> **Admin locked out?** On the server: `cd ~/app/api && npm run reset-admin -- you@example.com 'NewPassword123'`.

---

## 8. Open and test the app
1. In your browser, open **`http://<PUBLIC_IP>/`**. Use **http**, not https.
2. Choose a photo and click **Analyse image**.

4. Open **`http://<PUBLIC_IP>/blog`**, then **`/contact`** and send a test message.
5. Open **`http://<PUBLIC_IP>/admin/`** and log in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from step 7b. **Change
   the password** under **My account**, then add your teammates under **Users**, choosing each person's role
   (admin / editor / author).

Test the API from your PC:
```powershell
curl.exe http://<PUBLIC_IP>/health
curl.exe -X POST "http://<PUBLIC_IP>/api/predict" -F "image=@samples\psoriasis.jpg"
```

> **Want a private API?** On the server, run `nano ~/app/api/.env`, put a long random value after `API_KEY=`, save
> with **Ctrl+O, Enter, Ctrl+X**, then run `sudo systemctl restart skin-api`. The web page then shows an *API key*
> field, and API calls need the header `x-api-key`.

---

## 9. Everyday use: stop, start, update
| Task | How |
|------|-----|
| **Pause the server** to save hours or credits | EC2 → Instances → tick it → **Instance state → Stop instance**. You don't pay for compute while it's stopped; the disk is kept |
| **Start it again** | **Instance state → Start instance**. The app starts by itself. ⚠️ **The public IP changes** after every stop/start, so copy the new one |
| **Pause the database** | RDS → Databases → `skin-db` → **Actions → Stop temporarily**. ⚠️ AWS **starts it again automatically after 7 days**, so stop it again if needed |
| **Deploy new code** after a `git push` | Connect (step 6) and run `cd ~/app && git pull && cd api && bash deploy/setup-ec2.sh` |
| **See the app's logs** | `sudo journalctl -u skin-api -f` (Ctrl+C to exit) |
| **Restart the app** | `sudo systemctl restart skin-api` |
| **Check memory** | `free -m` |

> **Want an IP that never changes?** That's an **Elastic IP**: EC2 → Elastic IPs → Allocate → Associate it with the
> instance. Public IPv4 addresses (including Elastic IPs) are billed by the hour at about $0.005/hour, which comes
> out of your credits. An Elastic IP that is **not attached to a running instance** still costs money, so release
> it when you no longer need it.

---

## 10. Checklist: stay inside the free tier
- [ ] **Only one** instance, and it is **`t3.micro`** (or another type marked *Free tier eligible*)
- [ ] Disk is **20–30 GiB gp3**, and there are no extra volumes left from deleted instances (EC2 → **Volumes**)
- [ ] **No unattached Elastic IPs** (EC2 → **Elastic IPs**)
- [ ] **Only one** RDS database: **Single-AZ**, `db.t4g.micro` / `db.t3.micro`, **20 GiB**, storage autoscaling **off**
- [ ] No **RDS Proxy**, **Secrets Manager** secrets, **Performance Insights** paid tier, or **manual snapshots** you don't need
- [ ] The **zero-spend budget** from step 3 exists
- [ ] Check **Billing → Free Tier** and **Credits** once a week
- [ ] **Stop** the instance when nobody needs the app, for example between demos
- [ ] Everything is in **one region**. Check other regions in the top-right menu for forgotten resources
- [ ] Don't create load balancers, NAT gateways, RDS databases or extra services. This project doesn't need them

---

## 11. Clean up when the project is finished
To make sure nothing is ever charged:
1. **EC2 → Instances** → tick it → **Instance state → Terminate instance**. This deletes the server and its disk.
2. **RDS → Databases** → `skin-db` → **Actions → Delete**. Untick *Create final snapshot* (or keep one if you
   want the data, but snapshots beyond 20 GB cost money), tick the acknowledgement, and type `delete me`.
   Also check **RDS → Snapshots** for leftover manual snapshots.
3. **EC2 → Volumes**: delete any volume with state *available*.
4. **EC2 → Elastic IPs**: **Release** any you allocated.
5. **EC2 → Key pairs** and **Security groups**: you can delete `skin-key` and the `launch-wizard-…` group. They're
   free, so this is optional.
6. Keep the zero-spend budget until the account is closed.

---

## 12. Troubleshooting
| Problem | Fix |
|---------|-----|
| `t3.micro` doesn't say **Free tier eligible** | Type `micro` in the instance type search and pick the one that is eligible in your region (`t2.micro` on some older accounts). If nothing is eligible, your account's free period may be over; check **Billing → Free Tier** |
| The page doesn't open (time-out) at `http://<IP>/` | EC2 → your instance → **Security** tab → security group → **Edit inbound rules** → add **HTTP, port 80, source 0.0.0.0/0**. Also make sure you typed **http://**, not https:// |
| **502 Bad Gateway** | The app is still starting, or it crashed. Wait 30 seconds, then check `sudo journalctl -u skin-api -n 50` |
| **EC2 Instance Connect** fails to connect | The security group must allow **SSH (22)** from **0.0.0.0/0** (see step 5). Instance Connect works with Amazon Linux 2023 and Ubuntu images |
| `ssh: connection timed out` from your PC | Wrong IP (it changes after stop/start), or SSH isn't allowed from your IP in the security group |
| `Permission denied (publickey)` | Use the username `ec2-user` (Ubuntu: `ubuntu`) and the **same** `.pem` you created with the instance |
| `npm` gets **Killed** during setup | Out of memory. The setup script adds swap; re-run `bash deploy/setup-ec2.sh` |
| `401 Invalid or missing x-api-key` | `API_KEY` is set in `.env`. Paste it into the page, or empty it (step 8) |
| `/health` shows `"connected":false` with **ETIMEDOUT** | The database's security group doesn't allow the server. In RDS → `skin-db` → **Connectivity & security** → **Connected compute resources**, add the EC2 instance (*Set up EC2 connection*). Also check both are in the **same region and VPC** |
| `"connected":false` with **ER_ACCESS_DENIED_ERROR** | Wrong `DB_USER` / `DB_PASSWORD` in `.env`. The user is the RDS **master username** (`admin`) |
| `"connected":false` with **ENOTFOUND** | `DB_HOST` is mistyped. Copy the **Endpoint** again, without `https://` or a port |
| Can't log in to `/admin/` after connecting | The first admin is only created when the users table is empty. Run `npm run reset-admin -- you@example.com 'NewPassword123'` in `~/app/api` |
| You get a **billing alert email** | Check **Billing → Bills** to see which service it is, then go through the checklist in section 10 |

---

### Sources
AWS's free tier changes from time to time. Check the official pages for the current rules:
- [AWS Free Tier](https://aws.amazon.com/free) and its [FAQs](https://aws.amazon.com/free/faqs/)
- [AWS Billing: Choosing an AWS Free Tier plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)
- [AWS News Blog: new customers get up to $200 in credits](https://aws.amazon.com/blogs/aws/aws-free-tier-update-new-customers-can-get-started-and-explore-aws-with-up-to-200-in-credits)
- [Amazon EC2: Track your Free Tier usage](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html)
- [Amazon RDS Free Tier](https://aws.amazon.com/rds/free/)
- [Amazon RDS: Connecting an EC2 instance and a DB instance automatically](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/ec2-rds-connect.html)
- [Amazon RDS: Stopping a DB instance temporarily](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_StopInstance.html)

*Last checked: December 2026.*
