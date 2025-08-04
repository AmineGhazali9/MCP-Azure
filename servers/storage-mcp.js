import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { BlobServiceClient } from '@azure/storage-blob';
import dotenv from 'dotenv';

dotenv.config();

class StorageMCP {
  constructor() {
    this.server = new Server({
      name: 'azure-blob-storage',
      version: '1.0.0',
    }, {
      capabilities: {
        tools: {},
        resources: {},
      },
    });

    // Configuration Azure Blob Storage
    this.blobServiceClient = BlobServiceClient.fromConnectionString(
      process.env.AZURE_STORAGE_CONNECTION_STRING
    );
    
    this.containerName = 'pdf-documents';
    this.setupTools();
  }

  async ensureContainer() {
    const containerClient = this.blobServiceClient.getContainerClient(this.containerName);
    await containerClient.createIfNotExists({ access: 'container' });
  }

  setupTools() {
    this.server.setRequestHandler('tools/list', async () => {
      return {
        tools: [
          {
            name: 'upload_document',
            description: 'Uploader un document PDF',
            inputSchema: {
              type: 'object',
              properties: {
                fileName: { type: 'string', description: 'Nom du fichier' },
                fileContent: { type: 'string', description: 'Contenu du fichier en base64' },
                metadata: { type: 'object', description: 'Métadonnées du document' }
              },
              required: ['fileName', 'fileContent']
            }
          },
          {
            name: 'list_documents',
            description: 'Lister les documents',
            inputSchema: {
              type: 'object',
              properties: {
                prefix: { type: 'string', description: 'Préfixe pour filtrer' }
              }
            }
          },
          {
            name: 'generate_sas_url',
            description: 'Générer une URL SAS pour accéder au document',
            inputSchema: {
              type: 'object',
              properties: {
                fileName: { type: 'string', description: 'Nom du fichier' },
                expiryMinutes: { type: 'number', description: 'Durée de validité en minutes' }
              },
              required: ['fileName']
            }
          },
          {
            name: 'delete_document',
            description: 'Supprimer un document',
            inputSchema: {
              type: 'object',
              properties: {
                fileName: { type: 'string', description: 'Nom du fichier à supprimer' }
              },
              required: ['fileName']
            }
          }
        ]
      };
    });

    this.server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args } = request.params;

      await this.ensureContainer();

      switch (name) {
        case 'upload_document':
          return await this.uploadDocument(args.fileName, args.fileContent, args.metadata);
        case 'list_documents':
          return await this.listDocuments(args.prefix);
        case 'generate_sas_url':
          return await this.generateSasUrl(args.fileName, args.expiryMinutes);
        case 'delete_document':
          return await this.deleteDocument(args.fileName);
        default:
          throw new Error(`Tool ${name} not found`);
      }
    });
  }

  async uploadDocument(fileName, fileContent, metadata) {
    try {
      const containerClient = this.blobServiceClient.getContainerClient(this.containerName);
      const blockBlobClient = containerClient.getBlockBlobClient(fileName);
      
      // Convertir le contenu base64 en Buffer
      const buffer = Buffer.from(fileContent, 'base64');
      
      await blockBlobClient.upload(buffer, buffer.length, {
        blobHTTPHeaders: { blobContentType: 'application/pdf' },
        metadata: metadata || {},
      });

      const url = blockBlobClient.url;
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            url: url,
            fileName: fileName,
            size: buffer.length,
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

  async listDocuments(prefix) {
    try {
      const containerClient = this.blobServiceClient.getContainerClient(this.containerName);
      
      const documents = [];
      
      for await (const blob of containerClient.listBlobsFlat({ prefix })) {
        documents.push({
          name: blob.name,
          size: blob.properties.contentLength,
          lastModified: blob.properties.lastModified,
          metadata: blob.metadata,
        });
      }
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify(documents, null, 2),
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

  async generateSasUrl(fileName, expiryMinutes = 60) {
    try {
      const containerClient = this.blobServiceClient.getContainerClient(this.containerName);
      const blockBlobClient = containerClient.getBlockBlobClient(fileName);
      
      // Pour Azure Storage v12, utilisez generateBlobSASQueryParameters
      const { generateBlobSASQueryParameters, BlobSASPermissions } = await import('@azure/storage-blob');
      
      const sasUrl = await blockBlobClient.generateSasUrl({
        permissions: BlobSASPermissions.parse("r"),
        startsOn: new Date(),
        expiresOn: new Date(new Date().valueOf() + expiryMinutes * 60 * 1000),
      });
      
      return {
        content: [{
          type: 'text',
          text: sasUrl,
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

  async deleteDocument(fileName) {
    try {
      const containerClient = this.blobServiceClient.getContainerClient(this.containerName);
      const blockBlobClient = containerClient.getBlockBlobClient(fileName);
      
      await blockBlobClient.delete();
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ success: true, deleted: fileName }, null, 2),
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
    console.error('Storage MCP Server started');
  }
}

// Démarrer le serveur
const server = new StorageMCP();
server.start().catch(console.error);