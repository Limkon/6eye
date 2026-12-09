import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function buildWsFrame(opcode, payloadBuf) {
    const len = payloadBuf.length;
    let header;
    if (len < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x80 | (opcode & 0x0f);
        header[1] = len;
    } else if (len < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x80 | (opcode & 0x0f);
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = 0x80 | (opcode & 0x0f);
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payloadBuf]);
}

/**
 * 零外部依赖的 RFC 6455 标准 WebSocket 服务端握手与帧收发实现（供 Node.js server.js 直接使用）
 */
export function upgradeNodeWebSocket(req, socket, head, maxPayloadBytes = 256 * 1024) {
    const key = req.headers['sec-websocket-key'];
    if (!key || typeof key !== 'string') {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return null;
    }

    const acceptKey = crypto
        .createHash('sha1')
        .update(key.trim() + WS_MAGIC_GUID)
        .digest('base64');

    socket.write(
        [
            'HTTP/1.1 101 Switching Protocols',
            'Upgrade: websocket',
            'Connection: Upgrade',
            `Sec-WebSocket-Accept: ${acceptKey}`,
            '\r\n'
        ].join('\r\n')
    );

    socket.setNoDelay(true);

    let closed = false;
    let buffer = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
    let fragments = [];
    let fragmentOpcode = 0;
    let fragmentBytes = 0;

    const listeners = {
        message: [],
        close: [],
        error: []
    };

    function emitClose() {
        if (closed) return;
        closed = true;
        for (const fn of listeners.close) {
            try {
                fn();
            } catch (_) {}
        }
    }

    function sendText(text) {
        if (closed || socket.destroyed) return;
        const payload = Buffer.from(String(text), 'utf8');
        socket.write(buildWsFrame(0x1, payload));
    }

    function sendClose(code = 1000, reason = '') {
        if (closed) return;
        if (!socket.destroyed) {
            const reasonBuf = Buffer.from(String(reason).slice(0, 120), 'utf8');
            const payload = Buffer.alloc(2 + reasonBuf.length);
            payload.writeUInt16BE(code, 0);
            reasonBuf.copy(payload, 2);
            try {
                socket.write(buildWsFrame(0x8, payload));
                socket.end();
            } catch (_) {
                socket.destroy();
            }
        }
        emitClose();
    }

    function parseLoop() {
        while (buffer.length >= 2 && !closed) {
            const firstByte = buffer[0];
            const secondByte = buffer[1];
            const fin = (firstByte & 0x80) !== 0;
            const rsv = firstByte & 0x70;
            const opcode = firstByte & 0x0f;
            const masked = (secondByte & 0x80) !== 0;
            let payloadLen = secondByte & 0x7f;
            let offset = 2;

            // 客户端发往服务端的帧必须掩码且无未协商扩展位
            if (rsv !== 0 || !masked) {
                sendClose(1002, 'Protocol error');
                socket.destroy();
                return;
            }

            if (payloadLen === 126) {
                if (buffer.length < 4) return;
                payloadLen = buffer.readUInt16BE(2);
                offset = 4;
            } else if (payloadLen === 127) {
                if (buffer.length < 10) return;
                const bigLen = buffer.readBigUInt64BE(2);
                if (bigLen > BigInt(maxPayloadBytes)) {
                    sendClose(1009, 'Message too big');
                    socket.destroy();
                    return;
                }
                payloadLen = Number(bigLen);
                offset = 10;
            }

            if (payloadLen > maxPayloadBytes) {
                sendClose(1009, 'Message too big');
                socket.destroy();
                return;
            }

            const totalFrameLen = offset + 4 + payloadLen;
            if (buffer.length < totalFrameLen) return;

            const maskKey = buffer.subarray(offset, offset + 4);
            const payload = Buffer.from(buffer.subarray(offset + 4, totalFrameLen));
            buffer = buffer.subarray(totalFrameLen);

            for (let i = 0; i < payload.length; i++) {
                payload[i] ^= maskKey[i & 3];
            }

            // 控制帧处理：Close (0x8), Ping (0x9), Pong (0xA)
            if (opcode === 0x8) {
                sendClose(1000, '');
                return;
            }
            if (opcode === 0x9) {
                if (!socket.destroyed) {
                    socket.write(buildWsFrame(0x0a, payload));
                }
                continue;
            }
            if (opcode === 0x0a) {
                continue;
            }

            // 数据帧处理：Text (0x1), Binary (0x2), Continuation (0x0)
            if (opcode === 0x1 || opcode === 0x2) {
                if (fin) {
                    const text = payload.toString('utf8');
                    for (const fn of listeners.message) fn(text);
                } else {
                    fragments = [payload];
                    fragmentOpcode = opcode;
                    fragmentBytes = payload.length;
                }
            } else if (opcode === 0x0 && fragmentOpcode !== 0) {
                fragmentBytes += payload.length;
                if (fragmentBytes > maxPayloadBytes) {
                    sendClose(1009, 'Message too big');
                    socket.destroy();
                    return;
                }
                fragments.push(payload);
                if (fin) {
                    const merged = Buffer.concat(fragments);
                    fragments = [];
                    fragmentOpcode = 0;
                    fragmentBytes = 0;
                    const text = merged.toString('utf8');
                    for (const fn of listeners.message) fn(text);
                }
            } else {
                sendClose(1002, 'Unsupported frame');
                socket.destroy();
                return;
            }
        }
    }

    socket.on('data', chunk => {
        buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
        parseLoop();
    });
    socket.on('close', emitClose);
    socket.on('end', emitClose);
    socket.on('error', err => {
        for (const fn of listeners.error) {
            try {
                fn(err);
            } catch (_) {}
        }
        emitClose();
    });

    if (buffer.length > 0) {
        queueMicrotask(parseLoop);
    }

    return {
        send: sendText,
        close: sendClose,
        on(event, handler) {
            if (listeners[event]) listeners[event].push(handler);
        }
    };
}
