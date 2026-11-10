// Require Dependencies

const vscode				=	require('vscode');
const fs					=	require('fs');
const path					=	require('path');

// Context Key Used By The Custom ${projectTitle} Window Title Variable

const TITLE_CONTEXT_KEY		=	'dynamicProjectTitle.projectTitle';

/**
 * Describes The Supported Project Configuration File Structure
 *
 * @typedef {Object} ProjectConfig
 * @property {string} [name] Project Name Used For The Window Title
 */


/**
 * Gets The Different Configuration Levels For VS Code's window.title Setting
 *
 * This Allows The Extension To Distinguish Between Its Own Contributed Default,
 * A User-Level Override And An Intentional Workspace-Level Override
 *
 * @returns {ReturnType<vscode.WorkspaceConfiguration['inspect']>}
 */

function getWindowTitleConfiguration() {

	const config = vscode.workspace.getConfiguration('window');

	return config.inspect('title');

}

/**
 * Reads And Parses A JSON Configuration File
 *
 * @param {string} filePath Path To The JSON File
 * @returns {ProjectConfig|null} Parsed Configuration Or Null If The File Cannot Be Read
 */

function readJsonFile(filePath) {

	if(!fs.existsSync(filePath)) {
		return null;
	}

	try {

		const contents = fs.readFileSync(filePath,'utf8');

		return JSON.parse(contents);

	}
	catch(error) {

		console.error(`Dynamic Project Title: Unable to read ${filePath}:`,error);

		return null;

	}

}

/**
 * Gets The Project Title From Supported VS Code Configuration Files
 *
 * Files Are Checked In Priority Order:
 *
 * 1. .vscode/wireferry.json
 * 2. .vscode/sftp.json
 *
 * The First File Containing A Non-Empty "name" Property Wins
 *
 * @param {string} workspacePath Current Workspace Path
 * @returns {{title: string, source: string}|null} Project Title And Source File
 */

function getProjectTitle(workspacePath) {

	const vscodePath	=	path.join(workspacePath,'.vscode');
	const files			=	[

								'wireferry.json',
								'sftp.json'

							];

	for(const file of files) {

		const config = readJsonFile(path.join(vscodePath,file));

		if(

			config							&&
			typeof config.name === 'string'	&&
			config.name.trim() !== ''

		) {

			return {

				title	:	config.name.trim(),
				source	:	file

			};

		}

	}

	return null;

}

/**
 * Determines And Applies The Current Dynamic Project Title
 *
 * A Supported Configuration File's "name" Property Is Used When Available.
 * Otherwise, The Current Workspace Folder Name Is Used As The Fallback.
 *
 * VS Code Itself Appends ${separator}${activeEditorShort} Through The
 * configurationDefaults Entry In package.json
 *
 * @param {boolean} showNotification Whether To Display The Selected Title Source
 * @returns {Promise<void>}
 */

async function updateProjectTitle(showNotification = false) {

	const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

	if(!workspaceFolder) {
		return;
	}

	const projectTitle = getProjectTitle(workspaceFolder.uri.fsPath);

	// Use The First Supported Project Configuration File That Defines A Name

	if(projectTitle) {

		await vscode.commands.executeCommand('setContext',TITLE_CONTEXT_KEY,projectTitle.title);

		if(showNotification) {

			vscode.window.showInformationMessage(
				`Dynamic Project Title: Set from ${projectTitle.source}`
			);

		}

		return;

	}

	// No Supported Configuration File Was Found, So Fall Back To The Workspace Name

	await vscode.commands.executeCommand('setContext',TITLE_CONTEXT_KEY,workspaceFolder.name);

	if(showNotification) {

		vscode.window.showInformationMessage(
			'Dynamic Project Title: Set from workspace name'
		);

	}

}

/**
 * Applies The Correct Title Behaviour Based On Current VS Code Configuration
 *
 * Workspace Overrides Take Priority, Followed By Global User Overrides.
 * Dynamic Project Title Only Manages The Title When Neither Override Exists.
 *
 * @param {boolean} showNotification Whether To Display The Selected Title Source
 * @returns {Promise<void>}
 */

async function applyWindowTitleConfiguration(showNotification = false) {

	const titleConfig			=	getWindowTitleConfiguration();
	const hasWorkspaceOverride	=	titleConfig?.workspaceValue !== undefined || titleConfig?.workspaceFolderValue !== undefined;
	const hasGlobalOverride		=	titleConfig?.globalValue !== undefined;

	// Workspace Overrides Are Intentional Per-Project Titles And Always Win

	if(hasWorkspaceOverride) {

		await vscode.commands.executeCommand('setContext',TITLE_CONTEXT_KEY,undefined);

		if(showNotification) {

			vscode.window.showInformationMessage(
				'Dynamic Project Title: Using workspace window.title override'
			);

		}

		return;

	}

	// User-Level Overrides Prevent The Contributed Default From Being Used

	if(hasGlobalOverride) {

		await vscode.commands.executeCommand('setContext',TITLE_CONTEXT_KEY,undefined);

		if(showNotification) {

			vscode.window.showWarningMessage(
				'Dynamic Project Title: Your User window.title setting overrides this extension. Remove window.title from your User Settings to allow Dynamic Project Title to manage it.'
			);

		}

		return;

	}

	// No Explicit Override Exists, So Resolve The Dynamic Project Title

	await updateProjectTitle(showNotification);

}

/**
 * Activates The Dynamic Project Title Extension
 *
 * Registers The Custom Window Title Variable And Commands, Respects Existing
 * Workspace/User Overrides, Sets The Initial Project Title And Watches Supported
 * Configuration Files For Changes
 *
 * @param {vscode.ExtensionContext} context VS Code Extension Context
 * @returns {Promise<void>}
 */

async function activate(context) {

	// Register Command For Creating An Explicit Workspace-Level Window Title Override

	const setCustomTitleCommand = vscode.commands.registerCommand('dynamic-project-title.setCustomTitle',async () => {

			const title = await vscode.window.showInputBox({

				prompt			:	'Enter A Custom Window Title',
				placeHolder		:	'My Project'

			});

			// Cancelling The Input Box Requires No Further Action

			if(title === undefined) {
				return;
			}

			const trimmedTitle = title.trim();

			if(!trimmedTitle) {

				vscode.window.showWarningMessage(
					'Dynamic Project Title: Please enter a window title.'
				);

				return;

			}

			const config = vscode.workspace.getConfiguration('window');

			// Store The Custom Title At Workspace Scope So It Overrides Dynamic Behaviour

			await config.update('title',trimmedTitle,vscode.ConfigurationTarget.Workspace);

			vscode.window.showInformationMessage(
				`Dynamic Project Title: Window title set to "${trimmedTitle}".`
			);

		}

	);

	// Register Command For Removing An Existing Workspace-Level Window Title Override

	const removeCustomTitleCommand = vscode.commands.registerCommand('dynamic-project-title.removeCustomTitle',async () => {

			const config = vscode.workspace.getConfiguration('window');

			await config.update('title',undefined,vscode.ConfigurationTarget.Workspace);

			// Immediately Restore The Automatically Selected Project Title

			await applyWindowTitleConfiguration(false);

			vscode.window.showInformationMessage(
				'Dynamic Project Title: Custom window title removed.'
			);

		}
	);

	// Ensure Registered Commands Are Automatically Disposed With The Extension

	context.subscriptions.push(setCustomTitleCommand,removeCustomTitleCommand);

	// Register ${projectTitle} As A VS Code Window Title Variable

	await vscode.commands.executeCommand('registerWindowTitleVariable','projectTitle',TITLE_CONTEXT_KEY);

	// Apply The Initial Window Title Behaviour

	await applyWindowTitleConfiguration(true);

	// React When A User Or Workspace window.title Setting Changes

	const configurationWatcher = vscode.workspace.onDidChangeConfiguration(event => {

		if(event.affectsConfiguration('window.title')) {
			void applyWindowTitleConfiguration(false);
		}

	});

	context.subscriptions.push(configurationWatcher);

	// Get The Current Workspace Folder For Configuration File Watching

	const workspaceFolder = vscode.workspace.workspaceFolders?.[0];

	if(!workspaceFolder) {
		return;
	}

	// Watch Wireferry Configuration For Creation, Modification Or Removal

	const wireferryWatcher	=	vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(workspaceFolder,'.vscode/wireferry.json'));

	// Watch Legacy SFTP Configuration For Creation, Modification Or Removal

	const sftpWatcher		=	vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(workspaceFolder,'.vscode/sftp.json'));

	// Recalculate The Project Title Whenever A Supported Configuration File Changes

	const refreshTitle		=	() => { void applyWindowTitleConfiguration(false); };

	wireferryWatcher.onDidCreate(refreshTitle);
	wireferryWatcher.onDidChange(refreshTitle);
	wireferryWatcher.onDidDelete(refreshTitle);

	sftpWatcher.onDidCreate(refreshTitle);
	sftpWatcher.onDidChange(refreshTitle);
	sftpWatcher.onDidDelete(refreshTitle);

	// Dispose File Watchers When The Extension Is Deactivated

	context.subscriptions.push(wireferryWatcher,sftpWatcher);

}

/**
 * Cleans Up The Extension's Runtime Window Title Context
 *
 * @returns {Promise<void>}
 */

async function deactivate() {
	await vscode.commands.executeCommand('setContext',TITLE_CONTEXT_KEY,undefined);
}

module.exports = {

	activate,
	deactivate

};