import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DocumentAnalysisClient, AzureKeyCredential } from '@azure/ai-form-recognizer';
import dotenv from 'dotenv';

dotenv.config();

class DocumentIntelligenceMCP {
  constructor() {
    this.server = new Server({
      name: 'azure-document-intelligence',
      version: '1.0.0',
    }, {
      capabilities: {
        tools: {},
      },
    });

    // Configuration Azure
    this.client = new DocumentAnalysisClient(
      process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT,
      new AzureKeyCredential(process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY)
    );

    this.setupTools();
  }

  setupTools() {
    // Tool: Extraire le texte d'un PDF
    this.server.setRequestHandler('tools/list', async () => {
      return {
        tools: [
          {
            name: 'extract_text',
            description: 'Extraire le texte d\'un document PDF',
            inputSchema: {
              type: 'object',
              properties: {
                documentUrl: { type: 'string', description: 'URL du document PDF' }
              },
              required: ['documentUrl']
            }
          },
          {
            name: 'extract_tables',
            description: 'Extraire les tableaux d\'un document',
            inputSchema: {
              type: 'object',
              properties: {
                documentUrl: { type: 'string', description: 'URL du document PDF' }
              },
              required: ['documentUrl']
            }
          },
          {
            name: 'analyze_form',
            description: 'Analyser un formulaire',
            inputSchema: {
              type: 'object',
              properties: {
                documentUrl: { type: 'string', description: 'URL du document' },
                modelId: { type: 'string', description: 'ID du modèle à utiliser' }
              },
              required: ['documentUrl']
            }
          }
        ]
      };
    });

    this.server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args } = request.params;

      switch (name) {
        case 'extract_text':
          return await this.extractText(args.documentUrl);
        case 'extract_tables':
          return await this.extractTables(args.documentUrl);
        case 'analyze_form':
          return await this.analyzeForm(args.documentUrl, args.modelId);
        default:
          throw new Error(`Tool ${name} not found`);
      }
    });
  }

  async extractText(documentUrl) {
    try {
      const poller = await this.client.beginAnalyzeDocumentFromUrl(
        "prebuilt-read",
        documentUrl
      );
      
      const result = await poller.pollUntilDone();
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            text: result.content,
            pages: result.pages.length,
            tables: result.tables?.length || 0,
          }, null, 2),
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Error: ${error.message}`,
        }],
        isError: true,
      };
    }
  }

  async extractTables(documentUrl) {
    try {
      const poller = await this.client.beginAnalyzeDocumentFromUrl(
        "prebuilt-layout",
        documentUrl
      );
      
      const result = await poller.pollUntilDone();
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            tables: result.tables?.map(table => ({
              rowCount: table.rowCount,
              columnCount: table.columnCount,
              cells: table.cells,
            })) || [],
          }, null, 2),
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Error: ${error.message}`,
        }],
        isError: true,
      };
    }
  }

  async analyzeForm(documentUrl, modelId) {
    try {
      const poller = await this.client.beginAnalyzeDocumentFromUrl(
        modelId || "prebuilt-document",
        documentUrl
      );
      
      const result = await poller.pollUntilDone();
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            fields: result.documents[0]?.fields || {},
            confidence: result.documents[0]?.confidence,
          }, null, 2),
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Error: ${error.message}`,
        }],
        isError: true,
      };
    }
  }

  async start() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Document Intelligence MCP Server started');
  }
}

// Démarrer le serveur
const server = new DocumentIntelligenceMCP();
server.start().catch(console.error);