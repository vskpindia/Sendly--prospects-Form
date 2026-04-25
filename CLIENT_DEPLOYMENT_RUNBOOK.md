# Sendly Client Setup Guide

This guide is for setting up Sendly in your own Google environment.

It covers:

- connecting the Apps Script project
- setting the required Google Drive and spreadsheet resources
- deploying the web app correctly
- onboarding a client workspace
- verifying that the client workbook menu works

## 1. What you need before you start

You need:

- a Google account that will own the Sendly Apps Script deployment
- access to Google Drive and Google Sheets
- Node.js installed on your machine
- the Sendly project files on your machine

You will also need to create or identify:

- one Master Registry spreadsheet
- one Google Drive folder that will hold newly created client workspaces
- one Apps Script project for the `0408` code

## 2. Install the Apps Script CLI

Open a terminal in the project folder and install `clasp` if needed:

```powershell
npm install -g @google/clasp
```

Then log in:

```powershell
npx clasp login
```

## 3. Create or connect the Apps Script project

Use one Apps Script project for the `0408` folder.

If you already have an Apps Script project:

1. Open `0408/.clasp.json`
2. Set the `scriptId` to your Apps Script project id

If you do not have one yet:

1. Create a new standalone Apps Script project in Google Apps Script
2. Copy its Script ID from `Project Settings`
3. Put that Script ID into `0408/.clasp.json`

## 4. Prepare the Google resources

### Master Registry spreadsheet

Create a Google Sheet that will act as the Sendly registry.

This spreadsheet is used to track onboarded clients and their workspace metadata.

Save its spreadsheet ID.

### Onboarding root folder

Create a Google Drive folder where Sendly will create each new client workspace.

Save that folder ID.

## 5. Push the Apps Script code

Run all Apps Script deployment commands from the `0408` folder:

```powershell
cd 0408
```

Push the source:

```powershell
npx clasp push --force
```

## 6. Create the web app deployment

In the Apps Script editor:

1. Open the project
2. Click `Deploy > New deployment`
3. Choose `Web app`
4. Set `Execute as` to `Me`
5. Set access to the option that fits your environment
6. Deploy

After deployment, copy the web app URL ending in `/exec`.

That `/exec` URL is required. Do not use the project URL and do not use `https://script.google.com` by itself.

## 7. Set the required script properties

In the Apps Script editor, go to:

`Project Settings > Script Properties`

Set these properties:

- `MASTER_REGISTRY_ID`
- `ONBOARDING_ROOT_FOLDER_ID`
- `SENDLY_SIGNING_SECRET`
- `SENDLY_APPS_SCRIPT_URL`

What each property means:

- `MASTER_REGISTRY_ID`: spreadsheet id of your Master Registry sheet
- `ONBOARDING_ROOT_FOLDER_ID`: Google Drive folder id where client workspaces will be created
- `SENDLY_SIGNING_SECRET`: a private secret string used for signing and authentication
- `SENDLY_APPS_SCRIPT_URL`: the deployed Apps Script web app URL ending in `/exec`

Important:

- `SENDLY_APPS_SCRIPT_URL` must be the current deployed web app `/exec` URL
- if this URL is wrong, client workbooks will fail with network or authorization errors

## 8. Redeploy after setting properties

After script properties are set, update the web app deployment so the project is fully aligned.

You can do this in either of two ways.

### Option A: from the Apps Script editor

1. Click `Deploy > Manage deployments`
2. Edit the existing `Web app` deployment
3. Choose `New version`
4. Deploy

### Option B: from the terminal

Create a version:

```powershell
npx clasp version "initial client setup"
```

Then redeploy the existing web app deployment:

```powershell
npx clasp deployments
```

Use the existing web app deployment id from that list, then run:

```powershell
npx clasp redeploy <WEB_APP_DEPLOYMENT_ID> -V <VERSION_NUMBER> -d "initial client setup"
```

Important:

- `clasp push` alone is not enough
- the live `/exec` URL only serves the last deployed version

## 9. Onboard the first client workspace

Once the project is deployed and properties are set:

1. Open the Apps Script project
2. Run the onboarding flow from the Sendly setup/admin menu
3. Enter the client id and client name when prompted

This creates the client workspace and provisions the client workbook shim.

## 10. Verify the client workbook

Open the new client's Master Data workbook.

Confirm:

- the `Sendly` menu appears
- the workbook opens without Apps Script errors
- `Generate Referral Links` works
- `Generate QR Codes` works
- `Send Welcome Emails` works if email setup is ready

## 11. Normal update flow

Whenever you change the Apps Script code later, always do all three steps:

1. Push
2. Version
3. Redeploy

Example:

```powershell
npx clasp push --force
npx clasp version "describe the change"
npx clasp redeploy <WEB_APP_DEPLOYMENT_ID> -V <VERSION_NUMBER> -d "describe the change"
```

If you skip redeploy, the client workbooks may continue calling old server code.

## 12. If a client workbook was created with the wrong server URL

Each onboarded workbook stores these values in its bound script:

- `ENGINE_URL`
- `CLIENT_ID`
- `API_TOKEN`

If the workbook was provisioned while `SENDLY_APPS_SCRIPT_URL` was wrong, that workbook may stay broken even after you fix the engine deployment.

To repair it:

1. Open the client workbook
2. Go to `Extensions > Apps Script`
3. Check the bound script values
4. Confirm `ENGINE_URL` is a valid Apps Script `/exec` URL
5. If not, reprovision the workbook or update the shim values correctly

## 13. Common issues

### `Network Error ... 404`

Usually means the workbook is calling the wrong URL.

Check:

- `SENDLY_APPS_SCRIPT_URL` in the engine script properties
- `ENGINE_URL` in the client workbook bound script

Both must point to the deployed Apps Script web app `/exec` URL.

### `Timestamp outside allowed skew`

Usually means the web app deployment is stale and still serving old code.

Fix:

1. `npx clasp push --force`
2. `npx clasp version "..."`
3. redeploy the existing web app deployment

### `Unauthorized`

Usually means the workbook reached the correct server, but the client shim credentials do not match.

Check:

- `CLIENT_ID`
- `API_TOKEN`
- whether the workbook was provisioned before the latest fix

## 14. Final checklist

Before using the system with real client data, confirm all of the following:

- Apps Script project is connected to the correct `0408` source
- `MASTER_REGISTRY_ID` is set
- `ONBOARDING_ROOT_FOLDER_ID` is set
- `SENDLY_SIGNING_SECRET` is set
- `SENDLY_APPS_SCRIPT_URL` is set to the current `/exec` URL
- the latest code has been pushed
- the web app has been redeployed after the latest change
- a fresh client onboarding run succeeds
- the new client workbook menu works end to end

If this checklist passes, the client environment is set up correctly.
