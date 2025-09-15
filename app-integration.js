/**
 * Sumora App Integration Library
 * Include this in your apps to integrate with the Sumora Hub API
 */

class SumoraIntegration {
  constructor(config = {}) {
    this.apiUrl = config.apiUrl || 'https://api.sumora.no';
    this.appId = config.appId || 'unknown';
    this.token = this.getTokenFromURL() || config.token;
    this.onUpgradeNeeded = config.onUpgradeNeeded || this.defaultUpgradeHandler;
    this.onError = config.onError || this.defaultErrorHandler;
  }

  /**
   * Get token from URL parameters (sent from Sumora Hub)
   */
  getTokenFromURL() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('token') || urlParams.get('sumoraToken');
  }

  /**
   * Validate if user can access the app
   */
  async validateAccess() {
    if (!this.token) {
      this.onError('No authentication token found');
      return false;
    }

    try {
      const response = await fetch(`${this.apiUrl}/api/auth/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.token}`
        },
        body: JSON.stringify({ appId: this.appId })
      });

      const result = await response.json();

      if (!response.ok) {
        this.onError(result.error || 'Validation failed');
        return false;
      }

      if (!result.canUse) {
        this.onUpgradeNeeded(result);
        return false;
      }

      return result;
    } catch (error) {
      this.onError('Network error during validation');
      return false;
    }
  }

  /**
   * Track usage after successful operation
   */
  async trackUsage() {
    if (!this.token) {
      return false;
    }

    try {
      const response = await fetch(`${this.apiUrl}/api/usage/track`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.token}`
        },
        body: JSON.stringify({ appId: this.appId })
      });

      const result = await response.json();

      if (!response.ok) {
        this.onError(result.error || 'Usage tracking failed');
        return false;
      }

      return result;
    } catch (error) {
      this.onError('Network error during usage tracking');
      return false;
    }
  }

  /**
   * Complete workflow: validate access, execute operation, track usage
   */
  async executeWithTracking(operation) {
    // Validate access first
    const validation = await this.validateAccess();
    if (!validation) {
      return false;
    }

    try {
      // Execute the operation
      const result = await operation();

      // Track usage after successful operation
      await this.trackUsage();

      return result;
    } catch (error) {
      this.onError(`Operation failed: ${error.message}`);
      return false;
    }
  }

  /**
   * Default upgrade handler
   */
  defaultUpgradeHandler(validationResult) {
    const { subscriptionStatus, dailyUsage, dailyLimit } = validationResult;
    
    let message = `Du har brukt opp dine daglige bruk (${dailyUsage}/${dailyLimit}).`;
    
    if (subscriptionStatus === 'free') {
      message += ' Oppgrader til Basic (99 NOK/måned) for 15 bruk per dag, eller Pro (249 NOK/måned) for 100 bruk per dag.';
    } else if (subscriptionStatus === 'basic') {
      message += ' Oppgrader til Pro (249 NOK/måned) for 100 bruk per dag.';
    }

    alert(message);
    
    // Redirect to upgrade page
    window.open('https://app.sumora.no/profile', '_blank');
  }

  /**
   * Default error handler
   */
  defaultErrorHandler(error) {
    console.error('Sumora Integration Error:', error);
    alert(`En feil oppstod: ${error}`);
  }

  /**
   * Show usage status to user
   */
  async showUsageStatus() {
    const validation = await this.validateAccess();
    if (validation) {
      const { dailyUsage, dailyLimit, subscriptionStatus } = validation;
      return {
        message: `Bruk i dag: ${dailyUsage}/${dailyLimit} (${subscriptionStatus} plan)`,
        usage: dailyUsage,
        limit: dailyLimit,
        plan: subscriptionStatus
      };
    }
    return null;
  }
}

// Usage examples:

/**
 * Example 1: Simple integration
 */
function simpleIntegration() {
  const sumora = new SumoraIntegration({
    appId: 'aiSammendrag',
    onUpgradeNeeded: (result) => {
      document.getElementById('upgrade-message').style.display = 'block';
    }
  });

  // Before each generation
  document.getElementById('generate-btn').addEventListener('click', async () => {
    const canProceed = await sumora.validateAccess();
    if (canProceed) {
      // Perform generation
      const result = await generateContent();
      
      // Track usage
      await sumora.trackUsage();
      
      // Show result
      displayResult(result);
    }
  });
}

/**
 * Example 2: Advanced integration with custom handlers
 */
function advancedIntegration() {
  const sumora = new SumoraIntegration({
    appId: 'taleKlar',
    onUpgradeNeeded: (result) => {
      showCustomUpgradeModal(result);
    },
    onError: (error) => {
      showErrorToast(error);
    }
  });

  // Using executeWithTracking for automatic handling
  document.getElementById('process-btn').addEventListener('click', async () => {
    const result = await sumora.executeWithTracking(async () => {
      return await processUserInput();
    });

    if (result) {
      displayProcessedResult(result);
    }
  });
}

/**
 * Example 3: Show usage status
 */
async function showUsageInfo() {
  const sumora = new SumoraIntegration({ appId: 'eventKlar' });
  const status = await sumora.showUsageStatus();
  
  if (status) {
    document.getElementById('usage-info').textContent = status.message;
  }
}

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SumoraIntegration;
}

// Make available globally
if (typeof window !== 'undefined') {
  window.SumoraIntegration = SumoraIntegration;
}