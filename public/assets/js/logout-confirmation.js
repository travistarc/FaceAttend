// Add event listeners to all logout links
document.addEventListener('DOMContentLoaded', function() {
    // Find all logout links and add confirmation
    const logoutLinks = document.querySelectorAll('a[href="/user/logout"]');
    
    logoutLinks.forEach(function(link) {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            if (confirm('Are you sure you want to logout?')) {
                window.location.href = '/user/logout';
            }
        });
    });
}); 