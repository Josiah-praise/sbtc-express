import { Payment } from "../types";
import { config } from "./config";

export function generateCheckoutPage(
  payment: Payment,
  baseUrl: string = config.backendBaseUrl
): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>sBTC Express Checkout</title>
    <script src="https://cdn.socket.io/4.7.4/socket.io.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode/1.5.3/qrcode.min.js"></script>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }

        .checkout-container {
            background: white;
            border-radius: 16px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.1);
            max-width: 480px;
            width: 100%;
            padding: 32px;
            text-align: center;
        }

        .payment-header {
            margin-bottom: 32px;
        }

        .payment-title {
            font-size: 24px;
            font-weight: 600;
            color: #1a1a1a;
            margin-bottom: 8px;
        }

        .payment-description {
            font-size: 16px;
            color: #666;
            margin-bottom: 16px;
        }

        .payment-amount {
            font-size: 32px;
            font-weight: 700;
            color: #f7931a;
            margin-bottom: 8px;
        }

        .payment-amount-usd {
            font-size: 14px;
            color: #888;
        }

        .qr-section {
            margin: 32px 0;
            padding: 24px;
            background: #f8f9fa;
            border-radius: 12px;
        }

        .qr-code {
            margin-bottom: 16px;
        }

        .qr-code canvas {
            border-radius: 8px;
        }

        .address-container {
            display: flex;
            gap: 8px;
            margin-top: 16px;
        }

        .address-input {
            flex: 1;
            padding: 12px;
            border: 2px solid #e1e5e9;
            border-radius: 8px;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            background: white;
        }

        .copy-button {
            padding: 12px 16px;
            background: #667eea;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-weight: 500;
            transition: background 0.2s;
        }

        .copy-button:hover {
            background: #5a6fd8;
        }

        .copy-button.copied {
            background: #10b981;
        }

        .status-section {
            margin-top: 32px;
        }

        .status-indicator {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 16px;
            border-radius: 8px;
            font-weight: 500;
            margin-bottom: 16px;
        }

        .status-pending {
            background: #fef3c7;
            color: #92400e;
        }

        .status-detected {
            background: #fed7aa;
            color: #c2410c;
        }

        .status-confirmed {
            background: #d1fae5;
            color: #065f46;
        }

        .status-expired {
            background: #fee2e2;
            color: #991b1b;
        }

        .timer {
            font-size: 14px;
            color: #666;
            margin-bottom: 16px;
        }

        .payment-instructions {
            background: #f0f9ff;
            border: 1px solid #0ea5e9;
            border-radius: 8px;
            padding: 16px;
            margin-top: 16px;
            text-align: left;
        }

        .payment-instructions h4 {
            color: #0c4a6e;
            margin-bottom: 8px;
            font-size: 14px;
        }

        .payment-instructions ol {
            color: #0c4a6e;
            font-size: 13px;
            line-height: 1.5;
            padding-left: 16px;
        }

        .wallet-buttons {
            display: flex;
            gap: 8px;
            margin-top: 16px;
            flex-wrap: wrap;
        }

        .wallet-button {
            flex: 1;
            min-width: 120px;
            padding: 12px 16px;
            background: #1a1a1a;
            color: white;
            text-decoration: none;
            border-radius: 8px;
            font-size: 14px;
            font-weight: 500;
            transition: background 0.2s;
        }

        .wallet-button:hover {
            background: #333;
        }

        .footer {
            margin-top: 32px;
            padding-top: 16px;
            border-top: 1px solid #e1e5e9;
            font-size: 12px;
            color: #888;
        }

        .spinner {
            display: inline-block;
            width: 16px;
            height: 16px;
            border: 2px solid #f3f3f3;
            border-top: 2px solid #667eea;
            border-radius: 50%;
            animation: spin 1s linear infinite;
        }

        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        @media (max-width: 480px) {
            .checkout-container {
                margin: 10px;
                padding: 24px;
            }
            
            .wallet-buttons {
                flex-direction: column;
            }
            
            .wallet-button {
                min-width: auto;
            }
        }
    </style>
</head>
<body>
    <div class="checkout-container">
        <div class="payment-header">
            <h1 class="payment-title">Complete Your Payment</h1>
            ${
              payment.description
                ? `<p class="payment-description">${payment.description}</p>`
                : ""
            }
            <div class="payment-amount">${(payment.amount / 100000000).toFixed(
              8
            )} sBTC</div>
            <div class="payment-amount-usd">≈ $${(
              (payment.amount / 100000000) *
              50000
            ).toFixed(2)} USD</div>
        </div>

        <div class="qr-section">
            <div class="qr-code" id="qr-code"></div>
            <div class="address-container">
                <input 
                    type="text" 
                    class="address-input" 
                    id="payment-address"
                    value="${payment.payment_address}" 
                    readonly
                >
                <button class="copy-button" id="copy-button" onclick="copyAddress()">
                    Copy
                </button>
            </div>
        </div>

        <div class="status-section">
            <div class="status-indicator status-pending" id="status-indicator">
                <span class="spinner"></span>
                <span id="status-text">Waiting for payment...</span>
            </div>
            
            <div class="timer" id="timer">
                Payment expires in: <span id="countdown"></span>
            </div>
        </div>

        <div class="payment-instructions">
            <h4>How to pay:</h4>
            <ol>
                <li>Open your sBTC wallet (Hiro Wallet, Xverse, etc.)</li>
                <li>Scan the QR code or copy the address above</li>
                <li>Send exactly <strong>${(payment.amount / 100000000).toFixed(
                  8
                )} sBTC</strong></li>
                <li>Confirm the transaction</li>
                <li>Wait for confirmation (usually 10-30 minutes)</li>
            </ol>
        </div>

        <div class="wallet-buttons">
            <a href="https://wallet.hiro.so/" target="_blank" class="wallet-button">
                Open Hiro Wallet
            </a>
            <a href="https://www.xverse.app/" target="_blank" class="wallet-button">
                Open Xverse
            </a>
        </div>

        <div class="footer">
            <p>Powered by sBTC Express • Secure sBTC Payments</p>
            <p>Payment ID: ${payment.id}</p>
        </div>
    </div>

    <script>
        // Payment configuration
        const PAYMENT_ID = '${payment.id}';
        const PAYMENT_ADDRESS = '${payment.payment_address}';
        const EXPIRES_AT = new Date('${payment.expires_at}');
        const SUCCESS_URL = '${payment.metadata?.success_url || ""}';
        const BASE_URL = '${baseUrl}';

        // Generate QR code
        document.addEventListener('DOMContentLoaded', function() {
            const qrContainer = document.getElementById('qr-code');
            QRCode.toCanvas(qrContainer, PAYMENT_ADDRESS, {
                width: 200,
                height: 200,
                colorDark: '#000000',
                colorLight: '#ffffff',
                margin: 1
            }, function(error) {
                if (error) console.error('QR Code generation failed:', error);
            });
        });

        // Copy address functionality
        function copyAddress() {
            const addressInput = document.getElementById('payment-address');
            const copyButton = document.getElementById('copy-button');
            
            addressInput.select();
            document.execCommand('copy');
            
            copyButton.textContent = 'Copied!';
            copyButton.classList.add('copied');
            
            setTimeout(() => {
                copyButton.textContent = 'Copy';
                copyButton.classList.remove('copied');
            }, 2000);
        }

        // Countdown timer
        function updateCountdown() {
            const now = new Date();
            const timeLeft = EXPIRES_AT - now;
            
            if (timeLeft <= 0) {
                document.getElementById('countdown').textContent = 'Expired';
                updateStatus('expired');
                return;
            }
            
            const hours = Math.floor(timeLeft / (1000 * 60 * 60));
            const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000);
            
            document.getElementById('countdown').textContent = 
                \`\${hours.toString().padStart(2, '0')}:\${minutes.toString().padStart(2, '0')}:\${seconds.toString().padStart(2, '0')}\`;
        }

        // Update payment status
        function updateStatus(status, txData = null) {
            const indicator = document.getElementById('status-indicator');
            const statusText = document.getElementById('status-text');
            
            // Remove all status classes
            indicator.className = 'status-indicator';
            
            switch(status) {
                case 'pending':
                    indicator.classList.add('status-pending');
                    statusText.innerHTML = '<span class="spinner"></span> Waiting for payment...';
                    break;
                    
                case 'detected':
                    indicator.classList.add('status-detected');
                    statusText.textContent = '🟠 Transaction detected! Waiting for confirmations...';
                    break;
                    
                case 'confirmed':
                    indicator.classList.add('status-confirmed');
                    statusText.textContent = '🟢 Payment confirmed! Redirecting...';
                    
                    // Redirect after 3 seconds
                    setTimeout(() => {
                        if (SUCCESS_URL) {
                            window.location.href = SUCCESS_URL;
                        } else {
                            window.location.href = \`${config.frontendBaseUrl}/payment-success?payment=\${PAYMENT_ID}\`;
                        }
                    }, 3000);
                    break;
                    
                case 'expired':
                    indicator.classList.add('status-expired');
                    statusText.textContent = '❌ Payment expired. Please create a new payment.';
                    break;
                    
                case 'failed':
                    indicator.classList.add('status-expired');
                    statusText.textContent = '❌ Payment failed. Please try again.';
                    break;
            }
        }

        // Real-time payment monitoring via polling
        async function checkPaymentStatus() {
            try {
                const response = await fetch(\`\${BASE_URL}/api/v1/payments/\${PAYMENT_ID}/status\`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json'
                    }
                });
                
                if (response.ok) {
                    const data = await response.json();
                    if (data.success && data.data.status !== 'pending') {
                        updateStatus(data.data.status, data.data.transaction);
                    }
                }
            } catch (error) {
                console.error('Failed to check payment status:', error);
            }
        }

        // Initialize
        updateCountdown();
        setInterval(updateCountdown, 1000);
        
        // Check payment status every 5 seconds
        setInterval(checkPaymentStatus, 5000);
        
        // Initial status check
        checkPaymentStatus();

        // Prevent form submission and navigation away
        window.addEventListener('beforeunload', function(e) {
            if (document.getElementById('status-indicator').classList.contains('status-pending')) {
                e.preventDefault();
                e.returnValue = 'Payment is still pending. Are you sure you want to leave?';
            }
        });
    </script>
</body>
</html>
  `.trim();
}

export default generateCheckoutPage;
